import base64
import os
import secrets
import time
from collections import defaultdict, deque
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse

from backend.models import SummonRequest
from backend.soul_parser import RateLimitError, summon_repo_soul

app = FastAPI(title="Anti-Hero Game API", version="3.0.0")


class _IpRateLimiter:
    def __init__(self, per_minute: int = 10, per_hour: int = 30) -> None:
        self.per_minute = per_minute
        self.per_hour = per_hour
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, ip: str, now: float | None = None) -> bool:
        ts = time.monotonic() if now is None else now
        hour_ago = ts - 3600.0
        if len(self._hits) > 1024:
            stale_ips = [k for k, v in self._hits.items() if not v or v[-1] < hour_ago]
            for k in stale_ips:
                self._hits.pop(k, None)
        bucket = self._hits[ip]
        while bucket and bucket[0] < hour_ago:
            bucket.popleft()
        minute_ago = ts - 60.0
        recent_min = sum(1 for t in bucket if t >= minute_ago)
        if recent_min >= self.per_minute or len(bucket) >= self.per_hour:
            return False
        bucket.append(ts)
        return True

    def reset(self) -> None:
        self._hits.clear()


_SUMMON_LIMITER = _IpRateLimiter(per_minute=10, per_hour=30)


def reset_rate_limiter() -> None:
    _SUMMON_LIMITER.reset()


def _client_ip(request: Request) -> str:
    xff = (request.headers.get("x-forwarded-for") or "").strip()
    if xff:
        return xff.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def playtest_auth_middleware(request: Request, call_next):
    expected = (os.getenv("PLAYTEST_CODE") or "").strip()
    if expected and request.method != "OPTIONS" and request.url.path not in ("/health", "/robots.txt"):
        auth = request.headers.get("authorization") or ""
        ok = False
        if auth.lower().startswith("basic "):
            try:
                decoded = base64.b64decode(auth[6:].strip()).decode("utf-8")
                _, _, pw = decoded.partition(":")
                ok = secrets.compare_digest(pw, expected)
            except Exception:
                ok = False
        if not ok:
            return PlainTextResponse(
                "비공개 테스트 중입니다. 입장 코드를 입력해주세요.",
                status_code=401,
                headers={"WWW-Authenticate": 'Basic realm="Anti-Hero Playtest"'},
            )
    return await call_next(request)


@app.get("/robots.txt")
async def robots_txt():
    return PlainTextResponse("User-agent: *\nDisallow: /\n")


@app.api_route("/health", methods=["GET", "HEAD"])
async def health():
    return {"ok": True, "version": "3.0.0"}


@app.post("/api/soul/summon")
async def api_summon_soul(req: SummonRequest, request: Request):
    if (req.github_url or "").strip():
        if not _SUMMON_LIMITER.allow(_client_ip(request)):
            return JSONResponse(
                {"detail": "잠시 숨을 골라줘. 1분 뒤 다시 소환하거나 아래 4직군으로 바로 출발할 수 있어."},
                status_code=429,
            )
    try:
        profile = await summon_repo_soul(req.github_url)
        return profile.model_dump()
    except ValueError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=400)
    except LookupError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=404)
    except RateLimitError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=429)
    except RuntimeError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=502)


_DIST_DIR = Path(__file__).resolve().parents[1] / "frontend" / "dist"

if _DIST_DIR.is_dir():
    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        candidate = (_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(_DIST_DIR.resolve()):
            return FileResponse(candidate)
        index_file = _DIST_DIR / "index.html"
        if index_file.is_file():
            return FileResponse(index_file)
        return {"ok": True, "version": "3.0.0"}
