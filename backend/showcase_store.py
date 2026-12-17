import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import time
from pathlib import Path
from typing import Optional

from backend.guards.rate_cache import DEFAULT_DB_PATH, canonical_cache_key

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_PBKDF2_ITERATIONS = 200_000


def _hash_password(password: str, salt: Optional[bytes] = None) -> str:
    salt_bytes = salt if salt is not None else secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, _PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt_bytes.hex()}${dk.hex()}"


def _verify_password(password: str, stored_hash: str) -> bool:
    try:
        alg, iters_str, salt_hex, dk_hex = stored_hash.split("$", 3)
        if alg != "pbkdf2_sha256":
            return False
        iters = int(iters_str)
        salt_bytes = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(dk_hex)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, iters)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


class ShowcaseAuthStore:
    def __init__(self, db_path: Path = DEFAULT_DB_PATH):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=5.0)
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    email TEXT UNIQUE NOT NULL,
                    nickname TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    created_at REAL NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    created_at REAL NOT NULL,
                    expires_at REAL NOT NULL,
                    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS showcase_items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    scan_id TEXT NOT NULL,
                    canonical_url TEXT UNIQUE NOT NULL,
                    target_url TEXT NOT NULL,
                    github_url TEXT,
                    category TEXT NOT NULL CHECK(category IN ('web','app')),
                    name TEXT NOT NULL,
                    pitch TEXT NOT NULL,
                    grade TEXT NOT NULL,
                    total_score INTEGER NOT NULL,
                    benchmark_tier TEXT NOT NULL,
                    detected_stack TEXT NOT NULL DEFAULT '[]',
                    upvotes INTEGER NOT NULL DEFAULT 0,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL,
                    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS showcase_votes (
                    item_id INTEGER NOT NULL,
                    user_id INTEGER NOT NULL,
                    created_at REAL NOT NULL,
                    PRIMARY KEY(item_id, user_id),
                    FOREIGN KEY(item_id) REFERENCES showcase_items(id) ON DELETE CASCADE,
                    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
                )
                """
            )

    # --- Auth ---

    def register_user(self, email: str, password: str, nickname: str) -> dict:
        clean_email = (email or "").strip().lower()
        clean_nick = (nickname or "").strip()
        if not _EMAIL_RE.match(clean_email) or len(clean_email) > 120:
            raise ValueError("올바른 이메일 주소를 입력해줘.")
        if not isinstance(password, str) or len(password) < 8 or len(password) > 128:
            raise ValueError("비밀번호는 8자 이상으로 설정해줘.")
        if len(clean_nick) < 2 or len(clean_nick) > 24:
            raise ValueError("닉네임은 2~24자로 입력해줘.")

        pw_hash = _hash_password(password)
        now = time.time()
        try:
            with self._connect() as conn:
                cur = conn.execute(
                    "INSERT INTO users (email, nickname, password_hash, created_at) VALUES (?, ?, ?, ?)",
                    (clean_email, clean_nick, pw_hash, now),
                )
                user_id = int(cur.lastrowid)
        except sqlite3.IntegrityError as exc:
            raise ValueError("이미 가입된 이메일 주소야.") from exc
        return {"id": user_id, "email": clean_email, "nickname": clean_nick}

    def authenticate_user(self, email: str, password: str) -> Optional[dict]:
        clean_email = (email or "").strip().lower()
        if not clean_email or not password:
            return None
        with self._connect() as conn:
            row = conn.execute(
                "SELECT id, email, nickname, password_hash FROM users WHERE email = ?",
                (clean_email,),
            ).fetchone()
        if not row or not _verify_password(password, row[3]):
            return None
        return {"id": int(row[0]), "email": row[1], "nickname": row[2]}

    def create_session(self, user_id: int, ttl_sec: int = 14 * 86400) -> str:
        raw_token = secrets.token_urlsafe(32)
        now = time.time()
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                (_hash_token(raw_token), user_id, now, now + ttl_sec),
            )
        return raw_token

    def get_user_by_session(self, raw_token: str) -> Optional[dict]:
        tok = (raw_token or "").strip()
        if not tok:
            return None
        tok_hash = _hash_token(tok)
        now = time.time()
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT u.id, u.email, u.nickname, s.expires_at
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ?
                """,
                (tok_hash,),
            ).fetchone()
            if not row:
                return None
            if float(row[3]) <= now:
                conn.execute("DELETE FROM sessions WHERE token_hash = ?", (tok_hash,))
                return None
        return {"id": int(row[0]), "email": row[1], "nickname": row[2]}

    def delete_session(self, raw_token: str) -> None:
        tok = (raw_token or "").strip()
        if not tok:
            return
        with self._connect() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash_token(tok),))

    # --- Showcase ---

    def _format_item(
        self,
        row: tuple,
        viewer_user_id: Optional[int],
        voted_ids: set[int],
    ) -> dict:
        (
            item_id,
            user_id,
            scan_id,
            target_url,
            github_url,
            category,
            name,
            pitch,
            grade,
            total_score,
            benchmark_tier,
            stack_json,
            upvotes,
            created_at,
            updated_at,
            author_nickname,
        ) = row
        try:
            stack = json.loads(stack_json or "[]")
            if not isinstance(stack, list):
                stack = []
        except Exception:
            stack = []
        uid = int(user_id)
        iid = int(item_id)
        return {
            "id": iid,
            "scan_id": scan_id,
            "target_url": target_url,
            "github_url": github_url,
            "category": category,
            "name": name,
            "pitch": pitch,
            "grade": grade,
            "total_score": int(total_score),
            "benchmark_tier": benchmark_tier,
            "detected_stack": stack,
            "upvotes": int(upvotes),
            "upvoted": iid in voted_ids,
            "is_mine": viewer_user_id is not None and uid == int(viewer_user_id),
            "author_nickname": author_nickname or "빌더",
            "created_at": float(created_at),
            "updated_at": float(updated_at),
        }

    def _get_item_by_id(self, item_id: int, viewer_user_id: Optional[int] = None) -> Optional[dict]:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT s.id, s.user_id, s.scan_id, s.target_url, s.github_url, s.category,
                       s.name, s.pitch, s.grade, s.total_score, s.benchmark_tier,
                       s.detected_stack, s.upvotes, s.created_at, s.updated_at, u.nickname
                FROM showcase_items s
                JOIN users u ON u.id = s.user_id
                WHERE s.id = ?
                """,
                (item_id,),
            ).fetchone()
            if not row:
                return None
            voted_ids: set[int] = set()
            if viewer_user_id is not None:
                vrow = conn.execute(
                    "SELECT 1 FROM showcase_votes WHERE item_id = ? AND user_id = ?",
                    (item_id, viewer_user_id),
                ).fetchone()
                if vrow:
                    voted_ids.add(int(item_id))
        return self._format_item(row, viewer_user_id, voted_ids)

    def upsert_showcase_item(
        self,
        *,
        user_id: int,
        scan_id: str,
        target_url: str,
        github_url: Optional[str],
        category: str,
        name: str,
        pitch: str,
        grade: str,
        total_score: int,
        benchmark_tier: str,
        detected_stack: list[str],
    ) -> dict:
        if category not in ("web", "app"):
            raise ValueError("카테고리는 web 또는 app만 선택할 수 있어.")
        clean_name = (name or "").strip()
        clean_pitch = (pitch or "").strip()
        if len(clean_name) < 2 or len(clean_name) > 50:
            raise ValueError("서비스 이름은 2~50자로 입력해줘.")
        if len(clean_pitch) < 8 or len(clean_pitch) > 220:
            raise ValueError("강점 소개는 8~220자로 적어줘.")
        if grade == "DOA" or int(total_score) < 70:
            raise ValueError("70점 이상(DOA 제외) 검문을 통과한 서비스만 쇼케이스에 올릴 수 있어.")

        canon = canonical_cache_key(target_url)
        stack_json = json.dumps(list(detected_stack or [])[:8], ensure_ascii=False)
        now = time.time()

        with self._connect() as conn:
            existing = conn.execute(
                "SELECT id, user_id FROM showcase_items WHERE canonical_url = ?",
                (canon,),
            ).fetchone()
            if existing:
                ex_id, ex_uid = int(existing[0]), int(existing[1])
                if ex_uid != int(user_id):
                    raise PermissionError("이미 다른 개발자가 등록한 URL이야.")
                conn.execute(
                    """
                    UPDATE showcase_items
                    SET scan_id = ?, target_url = ?, github_url = ?, category = ?,
                        name = ?, pitch = ?, grade = ?, total_score = ?,
                        benchmark_tier = ?, detected_stack = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        scan_id,
                        target_url,
                        github_url,
                        category,
                        clean_name,
                        clean_pitch,
                        grade,
                        int(total_score),
                        benchmark_tier,
                        stack_json,
                        now,
                        ex_id,
                    ),
                )
                item_id = ex_id
            else:
                cur = conn.execute(
                    """
                    INSERT INTO showcase_items (
                        user_id, scan_id, canonical_url, target_url, github_url,
                        category, name, pitch, grade, total_score, benchmark_tier,
                        detected_stack, upvotes, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
                    """,
                    (
                        user_id,
                        scan_id,
                        canon,
                        target_url,
                        github_url,
                        category,
                        clean_name,
                        clean_pitch,
                        grade,
                        int(total_score),
                        benchmark_tier,
                        stack_json,
                        now,
                        now,
                    ),
                )
                item_id = int(cur.lastrowid)

        out = self._get_item_by_id(item_id, viewer_user_id=user_id)
        assert out is not None
        return out

    def list_showcase(
        self,
        category: str = "all",
        sort: str = "latest",
        viewer_user_id: Optional[int] = None,
        limit: int = 100,
    ) -> list[dict]:
        order_clause = {
            "latest": "s.updated_at DESC, s.id DESC",
            "score": "s.total_score DESC, s.upvotes DESC, s.updated_at DESC",
            "votes": "s.upvotes DESC, s.total_score DESC, s.updated_at DESC",
        }.get(sort, "s.updated_at DESC, s.id DESC")

        params: list = []
        where_clause = ""
        if category in ("web", "app"):
            where_clause = "WHERE s.category = ?"
            params.append(category)
        params.append(max(1, min(200, int(limit))))

        with self._connect() as conn:
            rows = conn.execute(
                f"""
                SELECT s.id, s.user_id, s.scan_id, s.target_url, s.github_url, s.category,
                       s.name, s.pitch, s.grade, s.total_score, s.benchmark_tier,
                       s.detected_stack, s.upvotes, s.created_at, s.updated_at, u.nickname
                FROM showcase_items s
                JOIN users u ON u.id = s.user_id
                {where_clause}
                ORDER BY {order_clause}
                LIMIT ?
                """,
                params,
            ).fetchall()
            voted_ids: set[int] = set()
            if viewer_user_id is not None and rows:
                vrows = conn.execute(
                    "SELECT item_id FROM showcase_votes WHERE user_id = ?",
                    (viewer_user_id,),
                ).fetchall()
                voted_ids = {int(r[0]) for r in vrows}

        return [self._format_item(r, viewer_user_id, voted_ids) for r in rows]

    def update_showcase_item(
        self,
        item_id: int,
        user_id: int,
        category: str,
        name: str,
        pitch: str,
    ) -> dict:
        if category not in ("web", "app"):
            raise ValueError("카테고리는 web 또는 app만 선택할 수 있어.")
        clean_name = (name or "").strip()
        clean_pitch = (pitch or "").strip()
        if len(clean_name) < 2 or len(clean_name) > 50:
            raise ValueError("서비스 이름은 2~50자로 입력해줘.")
        if len(clean_pitch) < 8 or len(clean_pitch) > 220:
            raise ValueError("강점 소개는 8~220자로 적어줘.")

        now = time.time()
        with self._connect() as conn:
            row = conn.execute("SELECT user_id FROM showcase_items WHERE id = ?", (item_id,)).fetchone()
            if not row:
                raise LookupError("등록된 쇼케이스 항목을 찾을 수 없어.")
            if int(row[0]) != int(user_id):
                raise PermissionError("본인이 등록한 항목만 수정할 수 있어.")
            conn.execute(
                """
                UPDATE showcase_items
                SET category = ?, name = ?, pitch = ?, updated_at = ?
                WHERE id = ?
                """,
                (category, clean_name, clean_pitch, now, item_id),
            )
        out = self._get_item_by_id(item_id, viewer_user_id=user_id)
        assert out is not None
        return out

    def delete_showcase_item(self, item_id: int, user_id: Optional[int], is_admin: bool = False) -> bool:
        with self._connect() as conn:
            row = conn.execute("SELECT user_id FROM showcase_items WHERE id = ?", (item_id,)).fetchone()
            if not row:
                raise LookupError("등록된 쇼케이스 항목을 찾을 수 없어.")
            if not is_admin and (user_id is None or int(row[0]) != int(user_id)):
                raise PermissionError("본인이 등록한 항목만 삭제할 수 있어.")
            conn.execute("DELETE FROM showcase_items WHERE id = ?", (item_id,))
        return True

    def toggle_upvote(self, item_id: int, user_id: int) -> tuple[int, bool]:
        now = time.time()
        with self._connect() as conn:
            exists = conn.execute("SELECT id FROM showcase_items WHERE id = ?", (item_id,)).fetchone()
            if not exists:
                raise LookupError("등록된 쇼케이스 항목을 찾을 수 없어.")
            voted = conn.execute(
                "SELECT 1 FROM showcase_votes WHERE item_id = ? AND user_id = ?",
                (item_id, user_id),
            ).fetchone()
            if voted:
                conn.execute(
                    "DELETE FROM showcase_votes WHERE item_id = ? AND user_id = ?",
                    (item_id, user_id),
                )
                conn.execute(
                    "UPDATE showcase_items SET upvotes = MAX(0, upvotes - 1) WHERE id = ?",
                    (item_id,),
                )
                now_upvoted = False
            else:
                conn.execute(
                    "INSERT INTO showcase_votes (item_id, user_id, created_at) VALUES (?, ?, ?)",
                    (item_id, user_id, now),
                )
                conn.execute(
                    "UPDATE showcase_items SET upvotes = upvotes + 1 WHERE id = ?",
                    (item_id,),
                )
                now_upvoted = True
            cnt_row = conn.execute(
                "SELECT upvotes FROM showcase_items WHERE id = ?",
                (item_id,),
            ).fetchone()
            count = int(cnt_row[0]) if cnt_row else 0
        return count, now_upvoted


showcase_store = ShowcaseAuthStore()
