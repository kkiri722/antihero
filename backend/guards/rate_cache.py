import asyncio
import json
import sqlite3
import time
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse, urlunparse

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "cache.db"
CACHE_TTL_SECONDS = 1800  # 30 minutes
DAILY_IP_LIMIT = 5
RATE_LIMIT_MSG = "오늘 무료 검문 5번 다 썼어. 내일 다시 오거나 로컬 MCP를 기다려."

SCAN_SEMAPHORE = asyncio.Semaphore(2)


def canonical_cache_key(url: str) -> str:
    p = urlparse(url.strip())
    scheme = p.scheme.lower()
    netloc = p.netloc.lower()
    path = p.path or "/"
    if path != "/" and path.endswith("/"):
        path = path.rstrip("/")
    return urlunparse((scheme, netloc, path, "", p.query, ""))


class RateCacheStore:
    def __init__(self, db_path: Path = DEFAULT_DB_PATH):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.db_path, timeout=5.0)

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS scan_cache (
                    url_key TEXT PRIMARY KEY,
                    payload TEXT NOT NULL,
                    created_at REAL NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS ip_quota (
                    ip TEXT NOT NULL,
                    day TEXT NOT NULL,
                    count INTEGER NOT NULL,
                    PRIMARY KEY (ip, day)
                )
                """
            )

    def get_cached(self, url: str, now: Optional[float] = None) -> Optional[dict]:
        key = canonical_cache_key(url)
        ts = now if now is not None else time.time()
        with self._connect() as conn:
            row = conn.execute(
                "SELECT payload, created_at FROM scan_cache WHERE url_key = ?",
                (key,),
            ).fetchone()
            if not row:
                return None
            payload_str, created_at = row
            if ts - created_at > CACHE_TTL_SECONDS:
                conn.execute("DELETE FROM scan_cache WHERE url_key = ?", (key,))
                return None
            return json.loads(payload_str)

    def set_cached(self, url: str, payload: dict, now: Optional[float] = None) -> None:
        key = canonical_cache_key(url)
        ts = now if now is not None else time.time()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO scan_cache (url_key, payload, created_at)
                VALUES (?, ?, ?)
                ON CONFLICT(url_key) DO UPDATE SET
                    payload = excluded.payload,
                    created_at = excluded.created_at
                """,
                (key, json.dumps(payload, ensure_ascii=False), ts),
            )

    def check_and_increment_ip(self, ip: str, day_str: str, limit: int = DAILY_IP_LIMIT) -> bool:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT count FROM ip_quota WHERE ip = ? AND day = ?",
                (ip, day_str),
            ).fetchone()
            current = row[0] if row else 0
            if current >= limit:
                return False
            conn.execute(
                """
                INSERT INTO ip_quota (ip, day, count) VALUES (?, ?, 1)
                ON CONFLICT(ip, day) DO UPDATE SET count = count + 1
                """,
                (ip, day_str),
            )
            return True


rate_cache = RateCacheStore()
