import asyncio
import json
import math
import os
import re
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from urllib.parse import quote, urlparse

import httpx

from backend.models import AxisBreakdown, RepoSoulProfile, RepoTrait, SoulAxis

class RateLimitError(RuntimeError):
    pass


_CACHE_TTL_SEC = 15 * 60
_DISK_CACHE_TTL_SEC = 6 * 60 * 60
_DISK_CACHE_MAX = 500
_CACHE_MAX = 128
_SOUL_CACHE: dict[str, tuple[float, RepoSoulProfile]] = {}
_INFLIGHT: dict[str, asyncio.Task[RepoSoulProfile]] = {}
_CACHE_DB_PATH = Path(__file__).resolve().parent / "data" / "cache.db"
_INITIALIZED_DB_PATHS: set[Path] = set()


def _put_mem_cache(cache_key: str, profile: RepoSoulProfile, ts: Optional[float] = None) -> None:
    if cache_key not in _SOUL_CACHE and len(_SOUL_CACHE) >= _CACHE_MAX:
        _SOUL_CACHE.pop(next(iter(_SOUL_CACHE)), None)
    _SOUL_CACHE[cache_key] = (time.monotonic() if ts is None else ts, profile)


def _init_disk_cache(db_path: Optional[Path] = None) -> sqlite3.Connection:
    path = (db_path or _CACHE_DB_PATH).resolve()
    is_new = path not in _INITIALIZED_DB_PATHS or not path.exists()
    if is_new:
        path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=5.0)
    if is_new:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS soul_profile_cache (
                cache_key TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                fetched_at REAL NOT NULL
            )
            """
        )
        _INITIALIZED_DB_PATHS.add(path)
    return conn


def _read_disk_cache(cache_key: str, *, allow_stale: bool = False) -> Optional[RepoSoulProfile]:
    try:
        conn = _init_disk_cache()
        try:
            row = conn.execute(
                "SELECT payload, fetched_at FROM soul_profile_cache WHERE cache_key = ?",
                (cache_key,),
            ).fetchone()
        finally:
            conn.close()
        if not row:
            return None
        payload, fetched_at = row
        if not allow_stale and (time.time() - float(fetched_at)) >= _DISK_CACHE_TTL_SEC:
            return None
        return RepoSoulProfile.model_validate(json.loads(payload))
    except Exception:
        return None


def _write_disk_cache(cache_key: str, profile: RepoSoulProfile, fetched_at: Optional[float] = None) -> None:
    try:
        ts = time.time() if fetched_at is None else float(fetched_at)
        conn = _init_disk_cache()
        try:
            conn.execute(
                """
                INSERT INTO soul_profile_cache (cache_key, payload, fetched_at)
                VALUES (?, ?, ?)
                ON CONFLICT(cache_key) DO UPDATE SET
                    payload = excluded.payload,
                    fetched_at = excluded.fetched_at
                """,
                (cache_key, json.dumps(profile.model_dump(), ensure_ascii=False), ts),
            )
            conn.execute(
                """
                DELETE FROM soul_profile_cache
                WHERE cache_key NOT IN (
                    SELECT cache_key FROM soul_profile_cache
                    ORDER BY fetched_at DESC
                    LIMIT ?
                )
                """,
                (_DISK_CACHE_MAX,),
            )
            conn.commit()
        finally:
            conn.close()
    except Exception:
        pass


def clear_soul_cache() -> None:
    _SOUL_CACHE.clear()
    _INFLIGHT.clear()

_BIGTECH_OWNERS = {
    "facebook",
    "meta",
    "vercel",
    "google",
    "microsoft",
    "openai",
    "reactjs",
    "torvalds",
    "apple",
    "amazon",
    "netflix",
    "nodejs",
    "python",
    "vuejs",
    "sveltejs",
}
_NAME_RE = re.compile(r"^[A-Za-z0-9._-]+$")

_AXIS_LABELS: dict[SoulAxis, str] = {
    "frontend": "Frontend",
    "backend": "Backend",
    "data": "Data·DB",
    "system": "System·Infra",
}

_AXIS_SKILLS: dict[SoulAxis, tuple[str, str]] = {
    "frontend": ("화면 폭격", "연쇄 스파크 평타"),
    "backend": ("자동 워커 포탑", "관통 넉백 평타"),
    "data": ("데이터 블랙홀", "부식 강화 평타"),
    "system": ("방화벽 파쇄파", "거대 철벽 평타"),
}

_LANG_TO_AXIS: dict[str, SoulAxis] = {
    "html": "frontend",
    "css": "frontend",
    "scss": "frontend",
    "sass": "frontend",
    "less": "frontend",
    "vue": "frontend",
    "svelte": "frontend",
    "astro": "frontend",
    "dart": "frontend",
    "swift": "frontend",
    "java": "backend",
    "kotlin": "backend",
    "go": "backend",
    "c#": "backend",
    "php": "backend",
    "ruby": "backend",
    "elixir": "backend",
    "sql": "data",
    "plpgsql": "data",
    "tsql": "data",
    "graphql": "data",
    "jupyter notebook": "data",
    "r": "data",
    "julia": "data",
    "rust": "system",
    "c": "system",
    "c++": "system",
    "zig": "system",
    "assembly": "system",
    "shell": "system",
    "bash": "system",
    "powershell": "system",
    "hcl": "system",
    "dockerfile": "system",
    "makefile": "system",
}

_SKIP_PARTS = {"node_modules", ".git", "dist", "build", ".next", ".venv", "venv", "__pycache__"}


def _load_github_token() -> str:
    tok = (os.getenv("GITHUB_TOKEN") or "").strip()
    if tok:
        return tok
    env_path = Path(__file__).resolve().parent / ".env"
    if env_path.is_file():
        for raw in env_path.read_text(encoding="utf-8-sig").splitlines():
            line = raw.strip()
            if line.startswith("GITHUB_TOKEN="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return ""


def parse_github_url(raw: str) -> tuple[str, str]:
    text = (raw or "").strip()
    if re.match(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+/?$", text):
        owner, repo = text.strip("/").split("/", 1)
    else:
        if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", text):
            text = "https://" + text
        p = urlparse(text)
        if p.scheme.lower() not in ("http", "https") or (p.hostname or "").lower() not in ("github.com", "www.github.com"):
            raise ValueError("https://github.com/아이디/레포명 형태로 넣어줘.")
        parts = [seg for seg in p.path.split("/") if seg]
        if len(parts) < 2:
            raise ValueError("아이디와 레포 이름이 모두 필요해.")
        owner, repo = parts[0], parts[1]

    if repo.endswith(".git"):
        repo = repo[:-4]
    if (
        not owner
        or not repo
        or owner in (".", "..")
        or repo in (".", "..")
        or len(owner) > 39
        or len(repo) > 100
        or not _NAME_RE.match(owner)
        or not _NAME_RE.match(repo)
    ):
        raise ValueError("올바른 GitHub 레포 주소가 아니야.")
    return owner, repo


def _normalize_percentages(scores: dict[SoulAxis, float]) -> tuple[AxisBreakdown, bool]:
    total = sum(max(0.0, v) for v in scores.values())
    if total <= 0.0:
        return AxisBreakdown(frontend=25, backend=25, data=25, system=25), True

    raw = {k: (max(0.0, v) / total) * 100.0 for k, v in scores.items()}
    floored = {k: int(math.floor(v)) for k, v in raw.items()}
    rem = 100 - sum(floored.values())
    for k, _ in sorted(raw.items(), key=lambda kv: kv[1] - floored[kv[0]], reverse=True)[:rem]:
        floored[k] += 1
    return AxisBreakdown(**floored), False


def classify_axes(languages: dict[str, int], tree_paths: list[str]) -> tuple[AxisBreakdown, bool, list[str]]:
    scores: dict[SoulAxis, float] = {"frontend": 0.0, "backend": 0.0, "data": 0.0, "system": 0.0}
    filtered = [
        p for p in tree_paths if not any(seg in _SKIP_PARTS for seg in p.split("/")[:-1])
    ]

    # Language bytes baseline (ambiguous JS/TS/Python split using path signals below)
    js_ts_bytes = 0
    py_bytes = 0
    for lang, nbytes in (languages or {}).items():
        low = lang.lower()
        val = float(max(0, nbytes))
        if low in ("typescript", "javascript"):
            js_ts_bytes += int(val)
        elif low == "python":
            py_bytes += int(val)
        elif low in _LANG_TO_AXIS:
            scores[_LANG_TO_AXIS[low]] += val

    fe_hits = be_hits = data_hits = sys_hits = 0
    key_files: list[str] = []
    for p in filtered:
        low = p.lower()
        base = low.rsplit("/", 1)[-1]
        if base.endswith((".md", ".txt", ".rst", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif", ".ico", ".lock")):
            continue
        if len(key_files) < 6 and base in (
            "app.tsx",
            "main.py",
            "schema.sql",
            "schema.prisma",
            "dockerfile",
            "package.json",
            "vite.config.ts",
            "next.config.ts",
            "next.config.js",
            "index.html",
            "cargo.toml",
            "go.mod",
        ):
            key_files.append(p.rsplit("/", 1)[-1])

        if base.endswith((".tsx", ".jsx", ".vue", ".svelte", ".astro", ".css", ".scss", ".html")) or any(
            seg in low for seg in ("/components/", "/pages/", "/ui/", "tailwind")
        ):
            fe_hits += 2
        if base.endswith((".sql", ".prisma", ".graphql", ".gql", ".ipynb", ".onnx", ".cbm")) or any(
            seg in low for seg in ("/migrations/", "/models/", "/dataset", "supabase/migrations", "schema")
        ):
            data_hits += 3
        if base in ("dockerfile", "makefile", "nginx.conf", "docker-compose.yml", "docker-compose.yaml") or any(
            seg in low for seg in (".github/workflows/", "/infra/", "/terraform/", "/helm/", "/k8s/")
        ):
            sys_hits += 3
        if any(
            seg in low for seg in ("/api/", "/server/", "/routes/", "/routers/", "/controllers/", "fastapi", "django", "express", "nestjs")
        ):
            be_hits += 2
        elif base.endswith(".py"):
            if any(tok in low for tok in ("model", "train", "data", "ml", "torch", "pandas", "sql")):
                data_hits += 2
            else:
                be_hits += 1

    # Distribute ambiguous JS/TS bytes
    if js_ts_bytes > 0:
        if fe_hits + be_hits > 0:
            fe_share = max(0.2, fe_hits / max(1, fe_hits + be_hits))
            scores["frontend"] += js_ts_bytes * fe_share
            scores["backend"] += js_ts_bytes * (1.0 - fe_share)
        else:
            scores["frontend"] += js_ts_bytes * 0.7
            scores["backend"] += js_ts_bytes * 0.3

    # Distribute Python bytes
    if py_bytes > 0:
        if data_hits + be_hits > 0:
            data_share = data_hits / max(1, data_hits + be_hits)
            scores["data"] += py_bytes * data_share
            scores["backend"] += py_bytes * (1.0 - data_share)
        else:
            scores["backend"] += py_bytes

    # Path signals add modest reinforcement so small configs (Dockerfile, SQL, workflows) remain visible
    total_lang = sum(scores.values())
    unit = max(300.0, total_lang * 0.03)
    scores["frontend"] += fe_hits * unit * 0.4
    scores["backend"] += be_hits * unit * 0.4
    scores["data"] += data_hits * unit * 0.55
    scores["system"] += sys_hits * unit * 0.6

    if not key_files:
        for p in filtered:
            base = p.rsplit("/", 1)[-1]
            if not base.startswith(".") and "." in base and not base.lower().endswith((".md", ".png", ".jpg", ".webp")):
                key_files.append(base)
                if len(key_files) >= 6:
                    break

    axes, is_blank = _normalize_percentages(scores)
    return axes, is_blank, key_files


def _pick_axes(axes: AxisBreakdown) -> tuple[SoulAxis, SoulAxis, bool]:
    ordered: list[tuple[SoulAxis, int]] = sorted(
        [
            ("frontend", axes.frontend),
            ("backend", axes.backend),
            ("data", axes.data),
            ("system", axes.system),
        ],
        key=lambda kv: kv[1],
        reverse=True,
    )
    main_axis, main_pct = ordered[0]
    sub_axis = ordered[1][0]
    is_pureblood = main_pct >= 85
    if is_pureblood:
        sub_axis = main_axis
    return main_axis, sub_axis, is_pureblood


def _compute_stats(commit_count: int, repo_age_days: int) -> tuple[int, float, float]:
    # Log-normalized total power equivalence: heavy repos trade slight cooldown for HP
    weight = min(1.0, math.log1p(max(0, commit_count) + max(0, repo_age_days) * 0.15) / math.log1p(1200))
    max_hp = round(85 + weight * 40)
    cooldown_mult = round(0.88 + weight * 0.20, 2)
    crit_chance = round(0.15 - weight * 0.08, 3)
    return max_hp, cooldown_mult, crit_chance


def _select_traits(
    days_inactive: int,
    stars: int,
    open_issues: int,
    readme_len: int,
    has_license: bool,
) -> list[RepoTrait]:
    candidates: list[RepoTrait] = []
    if days_inactive >= 90:
        candidates.append(
            RepoTrait(
                id="stale_90d",
                name="묵은 먼지의 미련",
                default_effect="공격 시 중첩형 부식 도트 피해",
                inverted_effect="대시 시 먼지 폭발 + 2.5초 공속 가속",
            )
        )
    if stars <= 3:
        candidates.append(
            RepoTrait(
                id="low_stars",
                name="고독한 독방의 독기",
                default_effect="보스·단독 적 대상 피해량 +20%",
                inverted_effect="적 4기 이상일 때 주변 충격파 발산",
            )
        )
    elif stars >= 50:
        candidates.append(
            RepoTrait(
                id="high_stars",
                name="이승의 유명세",
                default_effect="투사체 크기 +25% (정예 출현 소폭 증가)",
                inverted_effect="정예·보스 처치 시 회복 구슬 확률 증가",
            )
        )
    if open_issues >= 5:
        candidates.append(
            RepoTrait(
                id="open_issues",
                name="봉합 안 된 상처",
                default_effect="잃은 체력 1칸당 영혼기 쿨타임 가속",
                inverted_effect="방 입장 시 최초 1회 피격 무효 껍질",
            )
        )
    if readme_len < 300:
        candidates.append(
            RepoTrait(
                id="short_readme",
                name="무명의 자객",
                default_effect="치명타 확률 +10% 집중",
                inverted_effect="근거리 부적 피해량 +25%",
            )
        )
    if not has_license:
        candidates.append(
            RepoTrait(
                id="no_license",
                name="저승 무법자",
                default_effect="바닥 둔화 늪·장판 피해 -50%",
                inverted_effect="방 입장 후 4초간 영혼기 쿨타임 2배 가속",
            )
        )
    return candidates[:2]


def build_solo_profile() -> RepoSoulProfile:
    return RepoSoulProfile(
        owner="404",
        repo="사공사자 단독행",
        mode="solo",
        axes=AxisBreakdown(frontend=25, backend=25, data=25, system=25),
        main_axis="frontend",
        sub_axis="backend",
        max_hp=100,
        base_cooldown_mult=0.92,
        crit_chance=0.08,
        summon_summary="빈손으로 온다고? 일단 내 404 부적 연사만으로 1층부터 뚫어보자. 다음 판엔 네 레포를 데려와.",
    )


def _build_summon_summary(
    axes: AxisBreakdown,
    main_axis: SoulAxis,
    sub_axis: SoulAxis,
    is_blank: bool,
    is_pureblood: bool,
    days_inactive: int,
    traits: list[RepoTrait],
) -> str:
    if is_blank:
        return "코드 없이 문서만 있는 백지 레포네. 25% 균형 [백지 설계자]로 시작하니 첫 방부터 원하는 축으로 물들여봐."
    main_pct = getattr(axes, main_axis)
    sub_pct = getattr(axes, sub_axis)
    m_skill, _ = _AXIS_SKILLS[main_axis]
    _, s_skill = _AXIS_SKILLS[sub_axis]
    if is_pureblood:
        base = f"{_AXIS_LABELS[main_axis]} 비중이 {main_pct}%라 순혈 각성! 주혼 [{m_skill}] + 부혼 [{s_skill}]로 빚었다."
    else:
        base = (
            f"트리를 털어보니 {_AXIS_LABELS[main_axis]}({main_pct}%)가 1위, "
            f"{_AXIS_LABELS[sub_axis]}({sub_pct}%)가 2위네. "
            f"주혼은 [{m_skill}], 평타 부혼은 [{s_skill}]로 달아줬다."
        )
    if days_inactive >= 90 and any(t.id == "stale_90d" for t in traits):
        base += f" {days_inactive}일 방치한 미련은 [묵은 먼지]로 얹어뒀고."
    return base


async def _fetch_repo_soul_from_github(owner: str, repo: str, cache_key: str) -> RepoSoulProfile:
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "anti-hero-game-v3"}
    token = _load_github_token()
    if token:
        headers["Authorization"] = f"Bearer {token}"

    base = f"https://api.github.com/repos/{owner}/{repo}"
    async with httpx.AsyncClient(timeout=8.0, headers=headers) as client:
        try:
            meta_resp = await client.get(base)
        except httpx.HTTPError:
            stale = await asyncio.to_thread(_read_disk_cache, cache_key, allow_stale=True)
            if stale is not None:
                _put_mem_cache(cache_key, stale)
                return stale
            raise RuntimeError("GitHub 서버 연결이 지연되고 있어. 잠시 후 다시 시도하거나 아래 4직군으로 출발해줘.")
        if meta_resp.status_code == 404:
            raise LookupError("비공개 금고는 저승 명부에서 안 보여. Public 주소를 넣거나 나 혼자 가자.")
        if meta_resp.status_code == 429 or (
            meta_resp.status_code == 403 and meta_resp.headers.get("x-ratelimit-remaining") == "0"
        ):
            stale = await asyncio.to_thread(_read_disk_cache, cache_key, allow_stale=True)
            if stale is not None:
                _put_mem_cache(cache_key, stale)
                return stale
            raise RateLimitError("GitHub 조회 한도에 잠시 걸렸어. 1분 뒤 다시 시도하거나 아래 4직군으로 바로 출발해줘.")
        if meta_resp.status_code >= 400:
            stale = await asyncio.to_thread(_read_disk_cache, cache_key, allow_stale=True)
            if stale is not None:
                _put_mem_cache(cache_key, stale)
                return stale
            raise RuntimeError(f"GitHub 명부 조회 실패 (HTTP {meta_resp.status_code})")

        try:
            meta = meta_resp.json()
        except ValueError:
            stale = await asyncio.to_thread(_read_disk_cache, cache_key, allow_stale=True)
            if stale is not None:
                _put_mem_cache(cache_key, stale)
                return stale
            raise RuntimeError("GitHub 응답을 해석하지 못했어. 잠시 후 다시 시도해줘.")
        branch = str(meta.get("default_branch") or "main")
        encoded_branch = quote(branch, safe="")
        lang_resp, tree_resp, commit_resp, readme_resp = await asyncio.gather(
            client.get(f"{base}/languages"),
            client.get(f"{base}/git/trees/{encoded_branch}?recursive=1"),
            client.get(f"{base}/commits?per_page=8"),
            client.get(f"{base}/readme"),
            return_exceptions=True,
        )

    languages: dict[str, int] = {}
    if isinstance(lang_resp, httpx.Response) and lang_resp.status_code == 200:
        try:
            data = lang_resp.json()
            if isinstance(data, dict):
                languages = {str(k): int(v) for k, v in data.items() if isinstance(v, (int, float))}
        except ValueError:
            pass

    tree_paths: list[str] = []
    if isinstance(tree_resp, httpx.Response) and tree_resp.status_code == 200:
        try:
            t_data = tree_resp.json()
            for entry in (t_data.get("tree") or [])[:2500]:
                if isinstance(entry, dict) and entry.get("type") == "blob" and isinstance(entry.get("path"), str):
                    tree_paths.append(entry["path"])
        except ValueError:
            pass

    recent_commits: list[str] = []
    if isinstance(commit_resp, httpx.Response) and commit_resp.status_code == 200:
        try:
            c_list = commit_resp.json()
            if isinstance(c_list, list):
                for c in c_list[:5]:
                    msg = str(((c.get("commit") or {}).get("message") or "")).splitlines()[0].strip()
                    if msg:
                        recent_commits.append(msg[:52])
        except ValueError:
            pass

    readme_len = 0
    if isinstance(readme_resp, httpx.Response) and readme_resp.status_code == 200:
        try:
            r_data = readme_resp.json()
            readme_len = int(r_data.get("size") or 0)
        except ValueError:
            pass

    stars = int(meta.get("stargazers_count") or 0)
    open_issues = int(meta.get("open_issues_count") or 0)
    has_license = bool(meta.get("license"))
    created_at = str(meta.get("created_at") or "")
    pushed_at = str(meta.get("pushed_at") or "")

    now_dt = datetime.now(timezone.utc)
    days_inactive = 0
    repo_age_days = 1
    try:
        if pushed_at:
            days_inactive = max(0, (now_dt - datetime.fromisoformat(pushed_at.replace("Z", "+00:00"))).days)
        if created_at:
            repo_age_days = max(1, (now_dt - datetime.fromisoformat(created_at.replace("Z", "+00:00"))).days)
    except ValueError:
        pass

    axes, is_blank, key_files = classify_axes(languages, tree_paths)
    main_axis, sub_axis, is_pureblood = _pick_axes(axes)
    commit_proxy = max(len(recent_commits) * 6, int(meta.get("size") or 0) // 25)
    max_hp, cd_mult, crit = _compute_stats(commit_proxy, repo_age_days)
    traits = _select_traits(days_inactive, stars, open_issues, readme_len, has_license)

    is_tourist = stars >= 5000 or owner.lower() in _BIGTECH_OWNERS
    mode = "tourist" if is_tourist else "soul"
    summary = (
        "이미 이승에서 대성공한 레포에 무슨 미련이 있냐? 관광 모드로 구경만 시켜줄 테니 기록은 네 진짜 레포로 남겨."
        if is_tourist
        else _build_summon_summary(axes, main_axis, sub_axis, is_blank, is_pureblood, days_inactive, traits)
    )

    profile = RepoSoulProfile(
        owner=owner,
        repo=repo,
        mode=mode,
        is_blank_slate=is_blank,
        axes=axes,
        main_axis=main_axis,
        sub_axis=sub_axis,
        is_pureblood=is_pureblood,
        max_hp=max_hp,
        base_cooldown_mult=cd_mult,
        crit_chance=crit,
        stars=stars,
        days_inactive=days_inactive,
        open_issues=open_issues,
        traits=traits,
        recent_commits=recent_commits,
        key_files=key_files,
        summon_summary=summary,
        github_url=f"https://github.com/{owner}/{repo}",
    )

    _put_mem_cache(cache_key, profile)
    await asyncio.to_thread(_write_disk_cache, cache_key, profile)
    return profile


async def summon_repo_soul(github_url: Optional[str]) -> RepoSoulProfile:
    raw = (github_url or "").strip()
    if not raw:
        return build_solo_profile()

    owner, repo = parse_github_url(raw)
    cache_key = f"{owner.lower()}/{repo.lower()}"
    now = time.monotonic()

    # L1 in-memory cache
    cached = _SOUL_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _CACHE_TTL_SEC:
        return cached[1]

    # L2 persistent SQLite cache (6h TTL)
    disk_cached = await asyncio.to_thread(_read_disk_cache, cache_key, allow_stale=False)
    if disk_cached is not None:
        _put_mem_cache(cache_key, disk_cached, now)
        return disk_cached

    # Singleflight: collapse concurrent identical repo lookups
    existing_task = _INFLIGHT.get(cache_key)
    if existing_task is not None:
        return await existing_task

    task = asyncio.create_task(_fetch_repo_soul_from_github(owner, repo, cache_key))
    _INFLIGHT[cache_key] = task
    try:
        return await task
    finally:
        if _INFLIGHT.get(cache_key) is task:
            _INFLIGHT.pop(cache_key, None)
