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

_DISABLE_DOCS = bool((os.getenv("PLAYTEST_CODE") or "").strip()) or os.getenv("ENV", "").lower() == "production"
app = FastAPI(
    title="Anti-Hero Game API",
    version="3.0.0",
    docs_url=None if _DISABLE_DOCS else "/docs",
    redoc_url=None if _DISABLE_DOCS else "/redoc",
    openapi_url=None if _DISABLE_DOCS else "/openapi.json",
)

_MAX_API_BODY_BYTES = 16 * 1024
_CSP_POLICY = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob:",
        "media-src 'self' data: blob:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
        "form-action 'self'",
    ]
)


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
_AUTH_FAIL_LIMITER = _IpRateLimiter(per_minute=20, per_hour=60)


def reset_rate_limiter() -> None:
    _SUMMON_LIMITER.reset()
    _AUTH_FAIL_LIMITER.reset()


def _client_ip(request: Request) -> str:
    xff = (request.headers.get("x-forwarded-for") or "").strip()
    if xff:
        return xff.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"

_DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]
_EXTRA_ORIGINS = [o.strip() for o in (os.getenv("ALLOWED_ORIGINS") or "").split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=[*_DEFAULT_ORIGINS, *_EXTRA_ORIGINS],
    allow_credentials=True,
    allow_methods=["GET", "POST", "HEAD", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        cl_raw = request.headers.get("content-length")
        if cl_raw:
            try:
                if int(cl_raw) > _MAX_API_BODY_BYTES:
                    return JSONResponse({"detail": "요청 크기가 너무 큽니다."}, status_code=413)
            except ValueError:
                return JSONResponse({"detail": "잘못된 요청 헤더입니다."}, status_code=400)

    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault(
        "Permissions-Policy",
        "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    )
    response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    response.headers.setdefault("X-Permitted-Cross-Domain-Policies", "none")
    response.headers.setdefault("Content-Security-Policy", _CSP_POLICY)
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "").lower()
    if proto == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, _exc: Exception):
    return JSONResponse({"detail": "서버 오류가 발생했습니다."}, status_code=500)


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
            if not _AUTH_FAIL_LIMITER.allow(_client_ip(request)):
                return PlainTextResponse(
                    "시도 횟수가 너무 많습니다. 잠시 후 다시 시도해주세요.",
                    status_code=429,
                )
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
        if any(part.startswith(".") for part in Path(full_path).parts):
            return PlainTextResponse("Not Found", status_code=404)
        candidate = (_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(_DIST_DIR.resolve()):
            if full_path.startswith("assets/"):
                headers = {"Cache-Control": "public, max-age=31536000, immutable"}
            elif full_path.startswith("game/"):
                headers = {"Cache-Control": "public, max-age=604800"}
            else:
                headers = None
            return FileResponse(candidate, headers=headers)
        index_file = _DIST_DIR / "index.html"
        if index_file.is_file():
            return FileResponse(index_file, headers={"Cache-Control": "no-cache"})
        return {"ok": True, "version": "3.0.0"}
