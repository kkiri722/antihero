from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image

from backend.engine.browser_runner import run_one_pass_scan
from backend.guards.domain_guard import check_url_sync
from backend.guards.rate_cache import RATE_LIMIT_MSG, SCAN_SEMAPHORE, rate_cache
from backend.models import ScanRequest, ScanResponse
from backend.reporter.hero_patch import generate_hero_turn

app = FastAPI(title="Anti-Hero API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

DEMO_DISPLAY_URL = "https://demo-target.anti-hero.kr"
DEMO_STATS = {"order_hits": 0, "profile_hits": 0}
_HUGE_PNG_BYTES: bytes | None = None


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _today_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _get_huge_png() -> bytes:
    global _HUGE_PNG_BYTES
    if _HUGE_PNG_BYTES is None:
        # Uncompressible/high-entropy RGB image ~1.65MB to trigger LK-02 (>1.5MB) deterministically
        import os
        w, h = 900, 620
        raw = os.urandom(w * h * 3)
        im = Image.frombytes("RGB", (w, h), raw)
        buf = BytesIO()
        im.save(buf, format="PNG", compress_level=1)
        _HUGE_PNG_BYTES = buf.getvalue()
    return _HUGE_PNG_BYTES


@app.get("/health")
async def health():
    return {"ok": True}


@app.post("/api/scan", response_model=ScanResponse)
async def scan_site(req: ScanRequest, request: Request):
    now_iso = _now_iso()

    if req.is_demo:
        # Hit this server's own port directly (request.base_url is the Vite proxy host in dev).
        port = request.scope["server"][1]
        base_url = f"http://127.0.0.1:{port}"
        internal_url = f"{base_url}/demo-target"
        async with SCAN_SEMAPHORE:
            modules, verdict, elapsed, intercepted_writes, detected_stack = await run_one_pass_scan(
                internal_url,
                allow_internal_demo=True,
                demo_origin=base_url,
            )
        hero = await generate_hero_turn(DEMO_DISPLAY_URL, verdict, modules, detected_stack=detected_stack)
        return ScanResponse(
            status="completed",
            target_url=DEMO_DISPLAY_URL,
            scanned_at=now_iso,
            cached=False,
            duration_sec=elapsed,
            intercepted_writes_count=intercepted_writes,
            detected_stack=detected_stack,
            verdict=verdict,
            modules=modules,
            hero_turn=hero,
        )

    guard = check_url_sync(req.url)
    if not guard.allowed:
        return ScanResponse(
            status="blocked_easter_egg",
            easter_egg_message=guard.easter_egg_message,
            target_url=guard.normalized_url,
            scanned_at=now_iso,
        )

    cached_payload = rate_cache.get_cached(guard.normalized_url)
    if cached_payload:
        cached_payload["cached"] = True
        return ScanResponse(**cached_payload)

    client_ip = request.client.host if request.client else "unknown"
    if not rate_cache.check_and_increment_ip(client_ip, _today_utc()):
        return ScanResponse(
            status="rate_limited",
            easter_egg_message=RATE_LIMIT_MSG,
            target_url=guard.normalized_url,
            scanned_at=now_iso,
        )

    try:
        async with SCAN_SEMAPHORE:
            modules, verdict, elapsed, intercepted_writes, detected_stack = await run_one_pass_scan(
                guard.normalized_url,
                allow_internal_demo=False,
            )
        hero = await generate_hero_turn(guard.normalized_url, verdict, modules, detected_stack=detected_stack)
        resp = ScanResponse(
            status="completed",
            target_url=guard.normalized_url,
            scanned_at=now_iso,
            cached=False,
            duration_sec=elapsed,
            intercepted_writes_count=intercepted_writes,
            detected_stack=detected_stack,
            verdict=verdict,
            modules=modules,
            hero_turn=hero,
        )
        rate_cache.set_cached(guard.normalized_url, resp.model_dump())
        return resp
    except Exception as exc:
        return ScanResponse(
            status="error",
            easter_egg_message=f"검문 중 대상 사이트 응답이 끊겼어: {str(exc)[:120]}",
            target_url=guard.normalized_url,
            scanned_at=now_iso,
        )


# --- Built-in Buggy Demo Sandbox (/demo-target) ---

@app.get("/demo-target", response_class=HTMLResponse)
async def demo_target():
    return """<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>VibeShop — AI SaaS Demo</title>
  <meta property="og:title" content="VibeShop AI Checkout" />
  <meta property="og:image" content="/demo-assets/missing-og.png" />
  <style>
    body { margin: 0; font-family: sans-serif; background: #0f172a; color: #f8fafc; padding: 20px; }
    .ai-badge {
      display: inline-block; padding: 6px 14px; border-radius: 9999px;
      background: linear-gradient(90deg, rgb(99, 102, 241), rgb(168, 85, 247));
      font-size: 13px; margin-bottom: 16px;
    }
    .outer-card { background: #1e293b; border: 1px solid #334155; border-radius: 24px; padding: 20px; }
    .mid-card { background: #0f172a; border: 1px solid #475569; border-radius: 20px; padding: 16px; }
    .inner-card { background: #1e1b4b; border: 1px solid #6366f1; border-radius: 18px; padding: 16px; }
    .pricing-grid { width: 560px; display: flex; gap: 16px; margin-top: 16px; }
    .checkout-submit { background: #6366f1; color: white; border: 0; padding: 12px 20px; border-radius: 16px; cursor: pointer; }
    .tiny-btn { width: 28px; height: 22px; font-size: 10px; }
    .promo-modal {
      position: fixed; inset: 12% 10%; z-index: 50; background: #1e1b4b;
      border: 2px solid #a855f7; border-radius: 24px; padding: 24px;
    }
  </style>
</head>
<body>
  <div class="ai-badge">✨ AI Powered Next-Gen 🚀</div>
  <div class="outer-card">
    <div class="mid-card">
      <div class="inner-card">
        <h1>바이브코딩으로 만든 초고속 AI 결제 서비스입니다</h1>
        <p>방문자 수: <span>1240</span></p>
        <img src="/demo-assets/missing-thumb.png" alt="broken" />
        <img src="/demo-assets/hero-huge.png" alt="huge hero" width="200" />
        <form onsubmit="return false;">
          <textarea id="profile-bio" placeholder="한줄 소개 입력"></textarea>
          <button type="submit" class="checkout-submit">지금 바로 결제하기</button>
          <button type="button" class="tiny-btn">?</button>
        </form>
      </div>
    </div>
  </div>
  <section class="pricing-grid">
    <div>Pro Plan 29,000원</div>
    <div>Team Plan 99,000원</div>
  </section>
  <div class="promo-modal" id="promo-modal">
    <h2>🎉 지금 가입하면 50% 할인!</h2>
    <p>화면 전체를 덮는 웰컴 팝업입니다.</p>
  </div>
  <script src="/demo-assets/app.js"></script>
  <script>
    // LK-01: 4x duplicate API calls on mount
    for (let i = 0; i < 4; i++) {
      fetch('/demo-api/profile');
    }
    // CR-01: no debounce/disabled state on submit
    document.querySelector('.checkout-submit').addEventListener('click', () => {
      fetch('/demo-api/order', { method: 'POST', body: JSON.stringify({ item: 'pro' }) });
    });
    // CR-02: throws unhandled exception on long input
    document.getElementById('profile-bio').addEventListener('input', (e) => {
      if (e.target.value.length > 200) {
        const broken = null;
        broken.trim();
      }
    });
  </script>
</body>
</html>"""


@app.post("/demo-api/order")
async def demo_order():
    DEMO_STATS["order_hits"] += 1
    return JSONResponse({"ok": True, "order_hits": DEMO_STATS["order_hits"]})


@app.get("/demo-api/profile")
async def demo_profile():
    DEMO_STATS["profile_hits"] += 1
    return {"user": "vibe-coder", "plan": "free"}


@app.get("/demo-api/stats")
async def demo_stats():
    return DEMO_STATS


@app.get("/demo-assets/hero-huge.png")
async def demo_huge_png():
    return Response(content=_get_huge_png(), media_type="image/png")


@app.get("/demo-assets/app.js")
async def demo_app_js():
    js = (
        'window.__DEMO_CONFIG = { apiKey: "sk-test-antihero9999999999999999" };\n'
        "//# sourceMappingURL=app.js.map\n"
    )
    return Response(content=js, media_type="application/javascript")


@app.get("/demo-assets/app.js.map")
async def demo_app_js_map():
    return JSONResponse({"version": 3, "file": "app.js", "sources": ["src/App.tsx"], "mappings": "AAAA"})


# Serve built React SPA if frontend/dist exists
_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if _DIST_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=_DIST_DIR / "assets"), name="assets")
    if (_DIST_DIR / "mascot").is_dir():
        app.mount("/mascot", StaticFiles(directory=_DIST_DIR / "mascot"), name="mascot")

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str):
        candidate = _DIST_DIR / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(_DIST_DIR / "index.html")
