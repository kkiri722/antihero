import socket
import threading
import time
from pathlib import Path

import httpx
import pytest
import uvicorn

from backend.engine.grader import compute_verdict
from backend.guards.domain_guard import (
    BIGTECH_MSG,
    GOV_FIN_MSG,
    LOCAL_MSG,
    check_url_sync,
)
from backend.guards.rate_cache import RateCacheStore
from backend.main import DEMO_STATS, app
from backend.models import CheckFinding, ModulesResult
from backend.reporter.hero_patch import build_fallback_hero_turn


def test_domain_guard_blocks_ssrf_and_easter_eggs():
    for bad in ["http://localhost:8000", "http://127.0.0.1:3000", "http://192.168.0.10", "http://10.0.0.5"]:
        dec = check_url_sync(bad)
        assert not dec.allowed
        assert dec.easter_egg_message == LOCAL_MSG

    for gov in ["https://www.mois.go.kr", "https://www.kbstar.com", "https://whitehouse.gov"]:
        dec = check_url_sync(gov)
        assert not dec.allowed
        assert dec.easter_egg_message == GOV_FIN_MSG

    for big in ["https://naver.com", "https://www.google.com", "https://github.com"]:
        dec = check_url_sync(big)
        assert not dec.allowed
        assert dec.easter_egg_message == BIGTECH_MSG

    bad_scheme = check_url_sync("file:///etc/passwd")
    assert not bad_scheme.allowed


def test_public_hostname_allowed_private_dns_blocked(monkeypatch):
    import socket
    from backend.guards import domain_guard

    def fake_dns(ip):
        return lambda host, *a, **k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 0))]

    monkeypatch.setattr(domain_guard.socket, "getaddrinfo", fake_dns("216.198.79.131"))
    assert domain_guard.check_url_sync("https://chongmubot.vercel.app/").allowed
    assert domain_guard.resolve_and_check_host("cdn.example-vibe.dev") == (True, None)
    assert domain_guard.resolve_and_check_host("8.8.8.8") == (True, None)

    # DNS rebinding to a private IP must still be blocked
    monkeypatch.setattr(domain_guard.socket, "getaddrinfo", fake_dns("10.0.0.7"))
    dec = domain_guard.check_url_sync("https://evil-rebind.example")
    assert not dec.allowed and dec.easter_egg_message == domain_guard.LOCAL_MSG


def test_rate_cache_ttl_and_ip_quota(tmp_path: Path):
    store = RateCacheStore(db_path=tmp_path / "test_cache.db")
    url = "https://example-vibe.dev/"
    store.set_cached(url, {"status": "completed", "target_url": url}, now=1000.0)

    # Normalizes trailing slash and hits within 30 min
    hit = store.get_cached("https://example-vibe.dev", now=2000.0)
    assert hit is not None
    assert hit["status"] == "completed"

    # Expires after 30 min (1800s)
    miss = store.get_cached("https://example-vibe.dev", now=2805.0)
    assert miss is None

    # 5/day IP quota
    for _ in range(5):
        assert store.check_and_increment_ip("1.2.3.4", "2026-12-15") is True
    assert store.check_and_increment_ip("1.2.3.4", "2026-12-15") is False
    assert store.check_and_increment_ip("1.2.3.4", "2026-12-16") is True


def test_grader_and_fallback_hero_turn():
    clean_modules = ModulesResult(
        crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")],
        leak=[CheckFinding(code="LK-01", passed=True, severity="warning", title="t", detail="d")],
        bounce=[CheckFinding(code="BN-01", passed=True, severity="warning", title="t", detail="d")],
        slop=[CheckFinding(code="SL-01", passed=False, severity="info", title="slop", detail="d")],
    )
    # High slop score must NOT degrade SPARED verdict
    spared = compute_verdict(clean_modules, slop_score=92, extra_api_calls=0, wasted_bandwidth_gb=0.0)
    assert spared.grade == "SPARED"
    assert spared.slop_score == 92

    bleeding_modules = ModulesResult(
        crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")],
        leak=[CheckFinding(code="LK-01", passed=False, severity="warning", title="API 중복", detail="4회 호출")],
        bounce=[],
        slop=[],
    )
    bleeding = compute_verdict(bleeding_modules, slop_score=10, extra_api_calls=3000, wasted_bandwidth_gb=0.0)
    assert bleeding.grade == "BLEEDING"

    hero = build_fallback_hero_turn("https://test.dev", bleeding, bleeding_modules)
    assert len(hero.briefing_lines) == 3
    assert "LK-01" in hero.agent_fix_prompt


def test_headline_and_key_stats_follow_failures():
    from backend.engine import grader

    bn_only = ModulesResult(
        crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")],
        leak=[CheckFinding(code="LK-01", passed=True, severity="warning", title="t", detail="d")],
        bounce=[
            CheckFinding(
                code="BN-01",
                passed=False,
                severity="warning",
                title="모바일",
                detail="d",
                metric="44×44px 미달 터치 영역 3건",
            )
        ],
        slop=[],
    )
    v1 = compute_verdict(
        bn_only, slop_score=45, extra_api_calls=0, wasted_bandwidth_gb=0.0,
        seed="https://chongmubot.vercel.app/", duration_sec=7.8, intercepted_writes=0,
    )
    v2 = compute_verdict(
        bn_only, slop_score=45, extra_api_calls=0, wasted_bandwidth_gb=0.0,
        seed="https://chongmubot.vercel.app/", duration_sec=7.8, intercepted_writes=0,
    )
    assert v1.grade == "BLEEDING"
    assert v1.headline in grader.HEADLINE_POOL["BN-01"]
    assert v1.headline == v2.headline
    assert 1 <= len(v1.key_stats) <= 3
    assert v1.key_stats[0].label == "모바일 390px"
    assert all(s.label != "AI 티 지수" for s in v1.key_stats)
    assert all(s.value not in ("+0회", "0GB") for s in v1.key_stats)

    lk06_only = ModulesResult(
        crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")],
        leak=[CheckFinding(code="LK-06", passed=False, severity="warning", title="보안 헤더·CORS·쿠키 플래그", detail="보안 헤더 누락 확인됨.", metric="보안 헤더 2종 누락")],
        bounce=[],
        slop=[CheckFinding(code="SL-01", passed=False, severity="info", title="과잉 굴곡", detail="d")],
    )
    v_lk06 = compute_verdict(lk06_only, slop_score=36, extra_api_calls=0, wasted_bandwidth_gb=0.0, seed="https://chongmubot.vercel.app/", duration_sec=7.7)
    hero_lk06 = build_fallback_hero_turn("https://chongmubot.vercel.app/", v_lk06, lk06_only, ["Vercel", "Vite"])
    assert len(hero_lk06.briefing_lines) == 3
    assert "클릭재킹" in hero_lk06.briefing_lines[1]
    assert "SL-01" not in hero_lk06.agent_fix_prompt

    both = ModulesResult(
        crash=[],
        leak=[CheckFinding(code="LK-03", passed=False, severity="critical", title="시크릿", detail="d", metric="1건 노출")],
        bounce=bn_only.bounce,
        slop=[],
    )
    v_doa = compute_verdict(both, slop_score=20, extra_api_calls=0, wasted_bandwidth_gb=0.0, seed="https://a.dev")
    assert v_doa.grade == "DOA"
    assert v_doa.headline in grader.HEADLINE_POOL["LK-03"]
    assert v_doa.key_stats[0].label == "치명 결함"

    clean = ModulesResult(
        crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")],
        leak=[],
        bounce=[],
        slop=[],
    )
    v_slop = compute_verdict(clean, slop_score=92, extra_api_calls=0, wasted_bandwidth_gb=0.0, seed="https://b.dev")
    assert v_slop.grade == "SPARED"
    assert v_slop.headline in grader.SPARED_SLOP


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_live_e2e_demo_scan_and_write_interception():
    port = _free_port()
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(config)
    t = threading.Thread(target=server.run, daemon=True)
    t.start()

    base = f"http://127.0.0.1:{port}"
    try:
        with httpx.Client(trust_env=False) as client:
            for _ in range(40):
                try:
                    if client.get(f"{base}/health", timeout=0.5).status_code == 200:
                        break
                except Exception:
                    time.sleep(0.1)

            DEMO_STATS["order_hits"] = 0
            resp = client.post(f"{base}/api/scan", json={"is_demo": True}, timeout=30.0)
            assert resp.status_code == 200
            data = resp.json()

            assert data["status"] == "completed"
            assert data["verdict"]["grade"] == "DOA"
            assert data["verdict"]["slop_score"] > 30
            assert data["duration_sec"] <= 15.5
            assert data["intercepted_writes_count"] >= 2

            from backend.engine import grader
            assert data["verdict"]["key_stats"]
            assert data["verdict"]["headline"] in grader.HEADLINE_POOL["LK-03"]

            by_code = {}
            for group in ("crash", "leak", "bounce", "slop"):
                for item in data["modules"][group]:
                    by_code[item["code"]] = item

            for expected_fail in ("CR-01", "CR-02", "CR-03", "LK-01", "LK-02", "LK-03", "BN-01", "BN-02"):
                assert by_code[expected_fail]["passed"] is False, f"Expected {expected_fail} to fail"

            assert by_code["CR-01"]["screenshot_b64"]
            assert by_code["BN-01"]["screenshot_b64"]
            assert len(data["hero_turn"]["briefing_lines"]) == 3
            assert "CR-01" in data["hero_turn"]["agent_fix_prompt"]

    # Critical safety guarantee: page.route blocked every POST /demo-api/order
            assert DEMO_STATS["order_hits"] == 0
    finally:
        server.should_exit = True
        t.join(timeout=3.0)


def test_v1_1_calibrations_and_cr05_happy_path():
    import asyncio
    from playwright.async_api import async_playwright
    from backend.engine import mod_bounce, mod_functional, mod_leak
    from backend.models import ModulesResult

    async def _run():
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
            ctx_obj = type("DummyCtx", (), {
                "target_url": "http://127.0.0.1/",
                "intercepted_writes": [],
                "api_requests": [],
                "page_errors": [],
                "console_errors": [],
                "responses": [],
                "js_bundles": [],
                "inline_scripts": [],
                "blocked_write_urls": set(),
                "allow_internal_demo": False,
                "demo_origin": "",
                "total_bytes": 0,
            })()

            # 1. BN-01 WCAG 2.2 AA (159x38 button + inline <a> pass; crowded 20x20 fail)
            page = await browser.new_page(viewport={"width": 390, "height": 844})
            await page.set_content("""
                <p>자세한 내용은 <a href="/terms" style="font-size:12px;">이용약관</a>을 참고하세요.</p>
                <button style="width:159px;height:38px;">선택하기</button>
            """)
            f_ok = await mod_bounce.check_bn01_mobile(page)
            assert f_ok.passed is True

            await page.set_content("""
                <div style="display:flex;gap:0;">
                    <button style="width:20px;height:20px;padding:0;border:0;">1</button>
                    <button style="width:20px;height:20px;padding:0;border:0;">2</button>
                </div>
            """)
            f_tiny = await mod_bounce.check_bn01_mobile(page)
            assert f_tiny.passed is False

            # 2. BN-02 transparent pointer-events-none toast wrapper must NOT trigger popup block
            await page.set_viewport_size({"width": 1440, "height": 900})
            await page.set_content("""
                <div style="position:fixed;inset:0;z-index:50;pointer-events:none;background:transparent;"></div>
                <main><h1>정상 본문</h1></main>
            """)
            f_toast = await mod_bounce.check_bn02_popup(page)
            assert f_toast.passed is True

            # 3. CR-05: pre-existing "undefined" in prose ignored, while new NaN is caught
            await page.set_content("""
                <p>JavaScript에서 undefined 설명 글입니다.</p>
                <form onsubmit="event.preventDefault(); document.getElementById('res').textContent = String(Number('abc'));">
                    <input type="number" id="amt" />
                    <button type="submit" id="calc-btn">계산</button>
                </form>
                <div id="res"></div>
                <script>
                    document.getElementById('calc-btn').addEventListener('click', () => {
                        document.getElementById('res').textContent = String(NaN);
                    });
                </script>
            """)
            f_nan, mutated = await mod_functional.check_cr05_happy_path(page, ctx_obj)
            assert mutated is True
            assert f_nan.passed is False and "NaN" in f_nan.detail

            # Dead shell button triggers CR-05 failure
            await page.set_content("""
                <form onsubmit="return false;">
                    <input type="text" id="name" />
                    <button type="submit" id="dead-btn">제출</button>
                </form>
            """)
            f_dead, _ = await mod_functional.check_cr05_happy_path(page, ctx_obj)
            assert f_dead.passed is False and "껍데기" in f_dead.detail

            # Working calculator passes CR-05
            await page.set_content("""
                <form onsubmit="event.preventDefault(); document.getElementById('out').textContent = '결과: 20000원';">
                    <input type="number" id="price" />
                    <button type="submit" id="ok-btn">계산하기</button>
                </form>
                <div id="out"></div>
            """)
            f_happy, _ = await mod_functional.check_cr05_happy_path(page, ctx_obj)
            assert f_happy.passed is True

            # 4. LK-03: JWT anon ignored, JWT service_role + sb_secret_ critical, Firebase AIza warning
            anon_jwt = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.sig1234567890"
            srv_jwt = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig1234567890"
            ctx_obj.js_bundles = [{"url": "https://a.dev/app.js", "text": f"const k='{anon_jwt}';"}]
            leaks_anon, _, _ = await mod_leak.run_leak_checks(page, ctx_obj)
            assert leaks_anon[2].passed is True

            ctx_obj.js_bundles = [{"url": "https://a.dev/app.js", "text": f"const k='{srv_jwt}';"}]
            leaks_srv, _, _ = await mod_leak.run_leak_checks(page, ctx_obj)
            assert leaks_srv[2].passed is False and leaks_srv[2].severity == "critical"

            fb_key = "AIza" + "B" * 35
            ctx_obj.js_bundles = [{"url": "https://a.dev/app.js", "text": f"firebaseConfig={{apiKey:'{fb_key}'}};"}]
            leaks_fb, _, _ = await mod_leak.run_leak_checks(page, ctx_obj)
            assert leaks_fb[2].passed is False and leaks_fb[2].severity == "warning"

            await browser.close()

    asyncio.run(_run())


def test_v1_1b_security_checks_and_stack_traces():
    import asyncio
    from backend.engine import mod_crash, mod_leak

    # 1. LK-05: dangerouslyAllowBrowser + __NEXT_DATA__ secret vs placeholder
    bad_corpus = [{"url": "https://a.dev/app.js", "text": "new OpenAI({ dangerouslyAllowBrowser: true })"}]
    next_bad = '{"props":{"pageProps":{"private_key":"-----BEGIN RSA PRIVATE KEY-----ABC"}}}'
    f_lk05 = mod_leak.check_lk05_payload_and_sdk(bad_corpus, next_bad, "https://a.dev/")
    assert f_lk05.passed is False and f_lk05.severity == "critical"

    next_placeholder = '{"props":{"pageProps":{"api_secret":"your_secret_key_here"}}}'
    f_lk05_ok = mod_leak.check_lk05_payload_and_sdk([{"url": "a.js", "text": "console.log(1)"}], next_placeholder, "https://a.dev/")
    assert f_lk05_ok.passed is True

    # 2. LK-06: CORS *+credentials, missing security headers on HTTPS, insecure auth cookie
    bad_ctx = type("C", (), {
        "target_url": "https://a.dev/",
        "doc_headers": {"content-type": "text/html"},
        "same_origin_headers": [{"access-control-allow-origin": "*", "access-control-allow-credentials": "true"}],
        "set_cookie_headers": ["session_id=abc123; Path=/"],
    })()
    f_lk06 = mod_leak.check_lk06_security_headers(bad_ctx)
    assert f_lk06.passed is False and f_lk06.severity == "warning"

    good_ctx = type("C", (), {
        "target_url": "https://a.dev/",
        "doc_headers": {
            "x-content-type-options": "nosniff",
            "x-frame-options": "DENY",
            "strict-transport-security": "max-age=31536000",
        },
        "same_origin_headers": [],
        "set_cookie_headers": ["session_id=abc123; Path=/; HttpOnly; Secure"],
    })()
    assert mod_leak.check_lk06_security_headers(good_ctx).passed is True

    # 3. CR-04: stack trace detection
    err_ctx = type("C", (), {
        "error_bodies": [{"url": "https://a.dev/api/x", "status": 500, "text": "Traceback (most recent call last):\n  File 'app.py'"}]
    })()
    f_cr04 = mod_crash.check_cr04_stack_traces(err_ctx)
    assert f_cr04.passed is False and f_cr04.severity == "warning"

    clean_ctx = type("C", (), {"error_bodies": [{"url": "https://a.dev/", "status": 200, "text": "Hello"}]})()
    assert mod_crash.check_cr04_stack_traces(clean_ctx).passed is True

    # 4. LK-04: /.env & /.git/HEAD vs SPA 200 OK HTML fallback
    async def _lk04_check():
        import socket, threading, time, uvicorn
        from fastapi import FastAPI
        from fastapi.responses import PlainTextResponse, HTMLResponse

        mini = FastAPI()

        @mini.get("/.env")
        def env_ep():
            return PlainTextResponse("APP_NAME=demo\nDATABASE_URL=postgres://user:supersecret@db/app\n")

        @mini.get("/.git/HEAD")
        def git_ep():
            return PlainTextResponse("ref: refs/heads/main\n")

        @mini.get("/spa/.env")
        def spa_env():
            return HTMLResponse("<!doctype html><html><body>SPA</body></html>")

        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        srv = uvicorn.Server(uvicorn.Config(mini, host="127.0.0.1", port=port, log_level="warning"))
        t = threading.Thread(target=srv.run, daemon=True)
        t.start()
        base = f"http://127.0.0.1:{port}"
        try:
            import httpx
            with httpx.Client(trust_env=False) as c:
                for _ in range(30):
                    try:
                        if c.get(f"{base}/.git/HEAD", timeout=0.3).status_code == 200:
                            break
                    except Exception:
                        time.sleep(0.05)

            dummy_ctx = type("C", (), {"allow_internal_demo": True, "demo_origin": base})()
            async with httpx.AsyncClient(timeout=1.5, trust_env=False) as ac:
                res_env = await mod_leak._probe_sensitive_file(ac, f"{base}/.env", "env", dummy_ctx)
                res_git = await mod_leak._probe_sensitive_file(ac, f"{base}/.git/HEAD", "git", dummy_ctx)
                res_spa = await mod_leak._probe_sensitive_file(ac, f"{base}/spa/.env", "env", dummy_ctx)
            assert res_env and "DATABASE_URL" in res_env[1] and "supersecret" not in res_env[1]
            assert res_git == ("git", f"{base}/.git/HEAD")
            assert res_spa is None
        finally:
            srv.should_exit = True
            t.join(timeout=2.0)

    asyncio.run(_lk04_check())


def test_survival_score_percentile_and_cr03_og_messages(monkeypatch):
    import asyncio
    from backend.engine import mod_crash
    from backend.guards import domain_guard

    # 1. Fixed survival_score + top_percent mapping (AI slop excluded)
    spared = compute_verdict(
        ModulesResult(crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")]),
        slop_score=92,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
    )
    assert spared.survival_score == 100
    assert spared.top_percent == 1

    # CR-03 warn (-14) + BN-03 warn (-14) -> 72점 -> 상위 45%
    warn_two = compute_verdict(
        ModulesResult(
            crash=[CheckFinding(code="CR-03", passed=False, severity="warning", title="OG", detail="d")],
            bounce=[CheckFinding(code="BN-03", passed=False, severity="warning", title="FCP", detail="d")],
        ),
        slop_score=15,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
    )
    assert warn_two.grade == "BLEEDING"
    assert warn_two.survival_score == 72
    assert warn_two.top_percent == 45
    assert warn_two.site_profile == "정적·랜딩 앱"

    # LK-06 warning branches by site profile (static -16 vs backend -20 vs auth -26)
    lk06_mod = ModulesResult(leak=[CheckFinding(code="LK-06", passed=False, severity="warning", title="보안", detail="d")])
    v_static = compute_verdict(lk06_mod, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_auth=False, has_backend=False)
    v_backend = compute_verdict(lk06_mod, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_auth=False, has_backend=True)
    v_auth = compute_verdict(lk06_mod, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_auth=True, has_backend=True)
    assert v_static.survival_score == 84 and v_static.site_profile == "정적·랜딩 앱"
    assert v_backend.survival_score == 80 and v_backend.site_profile == "데이터·폼 앱"
    assert v_auth.survival_score == 74 and v_auth.site_profile == "인증·백엔드 앱"

    # CR-03 OG-only warning briefing should mention 썸네일/공유, not 버튼 먹통
    hero_og = build_fallback_hero_turn("https://kkiriplug.com", warn_two, ModulesResult(
        crash=[CheckFinding(code="CR-03", passed=False, severity="warning", title="OG", detail="d")],
        bounce=[CheckFinding(code="BN-03", passed=False, severity="warning", title="FCP", detail="d")],
    ))
    assert "썸네일" in hero_og.briefing_lines[1]
    assert "버튼 먹통" not in hero_og.briefing_lines[1]

    # Non-security DOA caps survival_score at 38 -> top_percent 83; security critical caps at 30 -> top_percent 89
    doa_single = compute_verdict(
        ModulesResult(crash=[CheckFinding(code="CR-01", passed=False, severity="critical", title="t", detail="d")]),
        slop_score=0,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
    )
    assert doa_single.grade == "DOA"
    assert doa_single.survival_score == 38
    assert doa_single.top_percent == 83

    doa_sec = compute_verdict(
        ModulesResult(leak=[CheckFinding(code="LK-03", passed=False, severity="critical", title="t", detail="d")]),
        slop_score=0,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
    )
    assert doa_sec.grade == "DOA"
    assert doa_sec.survival_score == 30
    assert doa_sec.top_percent == 89

    # 2. _fetch_og_image_ok: DNS failure message vs local IP block vs bigtech CDN allowed
    async def _og_checks():
        def raise_dns(host, *a, **k):
            raise socket.gaierror("DNS failed")

        monkeypatch.setattr(domain_guard.socket, "getaddrinfo", raise_dns)
        ok_dns, msg_dns = await mod_crash._fetch_og_image_ok("https://kkiriplug.com/icon-192.png", False, "")
        assert not ok_dns and "DNS" in msg_dns

        ok_local, msg_local = await mod_crash._fetch_og_image_ok("http://127.0.0.1/img.png", False, "")
        assert not ok_local and "내부 IP" in msg_local

        # Bigtech CDN must pass SSRF host check (unlike check_url_sync which blocks bigtech scans)
        class DummyResp:
            status_code = 200
            headers = {"content-type": "image/png"}
            content = b"png"

        class DummyClient:
            def __init__(self, *a, **k):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *a):
                return False

            async def get(self, url):
                return DummyResp()

        monkeypatch.setattr(
            domain_guard.socket,
            "getaddrinfo",
            lambda host, *a, **k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("140.82.113.4", 0))],
        )
        monkeypatch.setattr(mod_crash.httpx, "AsyncClient", DummyClient)
        ok_cdn, msg_cdn = await mod_crash._fetch_og_image_ok("https://github.com/og.png", False, "")
        assert ok_cdn is True and msg_cdn == ""

    asyncio.run(_og_checks())


def test_hero_patch_dotenv_loader_and_model_env(tmp_path: Path, monkeypatch):
    import os
    from backend.reporter.hero_patch import (
        DEFAULT_GEMINI_MODEL,
        _get_gemini_model,
        _load_dotenv,
    )

    env_file = tmp_path / ".env"
    env_file.write_text(
        "# comment\n\n"
        "GEMINI_API_KEY = 'from-dotenv'\n"
        'export GEMINI_MODEL="gemini-3.8-flash"\n'
        "PRESET_VAR=from-dotenv\n",
        encoding="utf-8",
    )

    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.setenv("PRESET_VAR", "from-process")

    _load_dotenv((env_file,))
    assert os.environ["GEMINI_API_KEY"] == "from-dotenv"
    assert os.environ["PRESET_VAR"] == "from-process"
    assert _get_gemini_model() == "gemini-3.8-flash"

    monkeypatch.setenv("GEMINI_MODEL", "   ")
    assert _get_gemini_model() == DEFAULT_GEMINI_MODEL

    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    assert _get_gemini_model() == DEFAULT_GEMINI_MODEL


def test_repo_url_parser_and_mismatch_guard():
    from backend.engine.mod_repo import (
        RepoSnapshot,
        parse_github_repo_url,
        verify_repo_matches_site,
    )

    assert parse_github_repo_url("https://github.com/kkiri722/antihero") == ("kkiri722", "antihero")
    assert parse_github_repo_url("github.com/kkiri722/antihero.git") == ("kkiri722", "antihero")
    assert parse_github_repo_url("https://github.com/kkiri722/antihero/tree/main") == ("kkiri722", "antihero")
    assert parse_github_repo_url("https://gitlab.com/a/b") is None
    assert parse_github_repo_url("https://github.com/onlyowner") is None

    snap = RepoSnapshot(
        owner="vibe",
        repo="chongmubot",
        homepage="https://chongmubot.vercel.app",
        all_paths=[("src/App.tsx", 1200), ("package.json", 300)],
        text_files={
            "package.json": '{"name":"chongmubot"}',
            "src/App.tsx": 'export function App(){ return <h1>총무봇 회비 정산</h1> }',
        },
    )

    # 1. Domain / repo name match
    ok_dom, _ = verify_repo_matches_site(snap, {"host": "chongmubot.vercel.app", "headings": ["딴소리"]})
    assert ok_dom is True

    # 2. Content match even on custom domain & commit drift
    ok_content, _ = verify_repo_matches_site(
        snap,
        {
            "host": "custom-settlement.kr",
            "title": "총무봇 회비 정산",
            "headings": ["총무봇", "회비 정산", "새기능"],
            "button_texts": ["정산하기"],
        },
    )
    assert ok_content is True

    # 3. Unrelated repo must trigger mismatch
    unrelated = RepoSnapshot(
        owner="other",
        repo="cat-gallery",
        all_paths=[("src/Cat.tsx", 500)],
        text_files={"src/Cat.tsx": "export const Cat = () => <div>Meow</div>"},
    )
    ok_bad, _ = verify_repo_matches_site(
        unrelated,
        {
            "host": "chongmubot.vercel.app",
            "title": "총무봇 회비 정산",
            "headings": ["모임 회비 자동 정산", "영수증 OCR"],
            "button_texts": ["정산 시작", "카카오톡 공유"],
            "api_paths": ["/api/settlement"],
        },
    )
    assert ok_bad is False


def test_repo_static_checks_and_zero_llm_budget(monkeypatch):
    import asyncio
    import json
    from backend.engine.mod_repo import RepoSnapshot, run_repo_checks
    from backend.models import HeroTurn
    from backend.reporter import hero_patch

    bad_snap = RepoSnapshot(
        owner="vibe",
        repo="messy-app",
        all_paths=[
            (".env", 80),
            ("src/App.tsx", 1200),
            ("src/components/UnusedOldCard.tsx", 400),
            ("src/backup_old.ts", 200),
            ("package.json", 300),
        ],
        text_files={
            ".env": "OPENAI_API_KEY=sk-proj-abc1234567890123456789012345",
            "package.json": json.dumps({"dependencies": {"react": "^19.0.0", "lodash": "^4.17.21"}}),
            "src/App.tsx": (
                "const api = 'http://localhost:8000/api/pay';\n"
                "const key = 'sk-proj-abc1234567890123456789012345';\n"
                + ("console.log('dbg');\n" * 10)
            ),
            "src/components/UnusedOldCard.tsx": "export function UnusedOldCard(){ return <div dangerouslySetInnerHTML={{__html:'x'}} />; }\n",
            "src/backup_old.ts": "export const old = 1;\n",
        },
    )
    findings = {f.code: f for f in run_repo_checks(bad_snap)}
    assert findings["GH-01"].passed is False and findings["GH-01"].severity == "critical"
    assert findings["GH-02"].passed is False
    assert findings["GH-03"].passed is False
    assert findings["GH-04"].passed is False
    assert findings["GH-05"].passed is False

    clean_snap = RepoSnapshot(
        owner="vibe",
        repo="clean-app",
        all_paths=[("src/App.tsx", 400), ("src/Card.tsx", 300), ("package.json", 200)],
        text_files={
            "package.json": json.dumps({"dependencies": {"react": "^19.0.0", "clsx": "^2.1.0"}}),
            "src/App.tsx": "import clsx from 'clsx';\nimport { Card } from './Card';\nexport function App(){ return <Card className={clsx('a')} />; }\n",
            "src/Card.tsx": "export function Card({ className }: { className: string }){ return <div className={className} />; }\n",
        },
    )
    clean_findings = run_repo_checks(clean_snap)
    assert all(f.passed for f in clean_findings)

    from backend.engine.mod_repo import extract_repo_tech_stack, merge_tech_stacks

    repo_stack = extract_repo_tech_stack(
        RepoSnapshot(
            owner="vibe",
            repo="s",
            text_files={
                "package.json": json.dumps({
                    "dependencies": {"react": "^19.0.0", "@supabase/supabase-js": "^2.49.0"},
                    "devDependencies": {"typescript": "~5.8.2"},
                }),
                "requirements.txt": "fastapi>=0.115.0\ncatboost>=1.2\n",
            },
        )
    )
    merged = merge_tech_stacks(["Cloudflare", "React"], repo_stack)
    assert "React 19" in merged and "React" not in merged
    assert "TypeScript 5.8" in merged and "FastAPI" in merged and "CatBoost" in merged and "Supabase" in merged

    # 2-axis separation: GH-01 (release critical) -> DOA; GH-02/GH-04 localhost (hygiene) -> SPARED; GH-05 client warning -> BLEEDING
    v_doa = compute_verdict(ModulesResult(repo=[findings["GH-01"]]), slop_score=10, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_auth=True, scan_mode="deep")
    v_hygiene_only = compute_verdict(ModulesResult(repo=[findings["GH-02"], findings["GH-04"]]), slop_score=10, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_auth=True, scan_mode="deep")
    v_release_warn = compute_verdict(ModulesResult(repo=[findings["GH-05"]]), slop_score=10, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_auth=True, scan_mode="deep")
    v_ok = compute_verdict(ModulesResult(repo=clean_findings), slop_score=10, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_auth=True, scan_mode="deep")
    assert v_doa.grade == "DOA" and v_doa.benchmark_tier == "로컬 PC 봉인 권장"
    assert v_doa.pillar_scores[-1].score == 9 and v_doa.pillar_scores[-1].max_score == 25
    assert v_hygiene_only.grade == "SPARED" and v_hygiene_only.hygiene_issue_count == 2
    assert "내부 정리 권장" in v_hygiene_only.benchmark_tier
    assert v_hygiene_only.pillar_scores[-1].score == 21 and v_hygiene_only.total_score == 96
    assert v_release_warn.grade == "BLEEDING" and v_release_warn.benchmark_tier == "지인 단톡방 베타급"
    assert v_ok.grade == "SPARED" and "토스" in v_ok.benchmark_tier and v_ok.total_score == 100

    # Zero-LLM guarantee: generate_hero_turn must NOT include modules.repo in Gemini facts JSON
    captured_facts: list[str] = []

    def fake_gemini(fact_json: str):
        captured_facts.append(fact_json)
        return HeroTurn(briefing_lines=["1", "2", "3"], agent_fix_prompt="BASE_PROMPT")

    monkeypatch.setenv("GEMINI_API_KEY", "dummy-key")
    monkeypatch.setattr(hero_patch, "_call_gemini_sync", fake_gemini)

    turn = asyncio.run(
        hero_patch.generate_hero_turn(
            "https://example.com",
            v_doa,
            ModulesResult(repo=[findings["GH-01"], findings["GH-02"]]),
            protected_assets=["ai_backend/best_catboost_regressor.cbm"],
        )
    )
    assert len(captured_facts) == 1
    assert "GH-01" not in captured_facts[0]
    assert "GH-02" not in captured_facts[0]
    assert "GH-01" in turn.agent_fix_prompt
    assert "DO_NOT_TOUCH" in turn.agent_fix_prompt
    assert "best_catboost_regressor.cbm" in turn.agent_fix_prompt
    assert "BASE_PROMPT" in turn.agent_fix_prompt
    assert turn.cleanup_fix_prompt is not None
    assert "GH-02" in turn.cleanup_fix_prompt
    assert "_trash_quarantine/" in turn.cleanup_fix_prompt


def test_repo_calibrations_referenced_models_cors_and_monster_files():
    from backend.engine import grader
    from backend.engine.mod_repo import (
        RepoSnapshot,
        collect_protected_assets,
        extract_repo_tech_stack,
        run_repo_checks,
    )
    from backend.reporter.hero_patch import build_fallback_hero_turn

    # 1. Protected ML model extensions (.cbm) & referenced CSV must NOT fail GH-02; unreferenced >1.5MB file MUST fail
    # 2. Multi-line CORS allow_origins with localhost must NOT fail GH-04
    # 3. 600+ line monster file only -> GH-05 hygiene info ("비대 단일 파일·모듈 분리 권장")
    # 4. Monorepo depth 1-2 manifests + standalone script (build_*.py) excluded from GH-02 orphans
    snap_ref = RepoSnapshot(
        owner="kkiri",
        repo="total_kkiri",
        all_paths=[
            ("ai_backend/best_catboost_regressor.cbm", 4_500_000),
            ("ai_backend/musicdata.csv", 19_200_000),
            ("ai_backend/main.py", 12_000),
            ("ai_backend/deep_coach.py", 35_000),
            ("ai_backend/build_doctor_kb.py", 8_000),
            (".github/workflows/sync.yml", 400),
            ("Dockerfile", 300),
            ("frontend/vite.config.ts", 400),
            ("frontend/src/features/studio/utils/twoTrackDsp.worker.js", 300),
            ("frontend/src/App.tsx", 300),
            ("frontend/src/Card.tsx", 300),
            ("frontend/package.json", 300),
            ("ai_backend/requirements.txt", 200),
        ],
        text_files={
            "frontend/vite.config.ts": "export default { server: { proxy: { '/api': 'http://localhost:8000' } } };\n",
            "frontend/src/features/studio/utils/twoTrackDsp.worker.js": "self.onmessage = () => {};\n",
            "frontend/src/App.tsx": "import { Card } from './Card';\nexport const App = () => <Card />;\n",
            "frontend/src/Card.tsx": "export const Card = () => null;\n",
            "frontend/package.json": '{"dependencies":{"react":"^19.0.0","@supabase/supabase-js":"^2.49.0"},"devDependencies":{"typescript":"~5.8.0"}}',
            "ai_backend/requirements.txt": "fastapi>=0.115.0\ncatboost>=1.2\n",
            "ai_backend/main.py": (
                "MODEL_PATH = 'best_catboost_regressor.cbm'\n"
                "DATA_PATH = 'musicdata.csv'\n"
                "app.add_middleware(\n"
                "    CORSMiddleware,\n"
                "    allow_origins=[\n"
                "        'https://kkiriplug.com',\n"
                "        'http://localhost:5173',\n"
                "    ],\n"
                ")\n"
            ),
            "ai_backend/deep_coach.py": "x = 1\n" * 650,
            "ai_backend/build_doctor_kb.py": "if __name__ == '__main__':\n    pass\n",
        },
    )
    res_ref = {f.code: f for f in run_repo_checks(snap_ref)}
    assert res_ref["GH-02"].passed is True and res_ref["GH-02"].axis == "hygiene"
    assert "보존" in res_ref["GH-02"].detail
    assert res_ref["GH-04"].passed is True
    assert res_ref["GH-05"].passed is False and res_ref["GH-05"].axis == "hygiene"
    assert res_ref["GH-05"].severity == "info"
    assert res_ref["GH-05"].title == "비대 단일 파일·모듈 분리 권장"

    protected = collect_protected_assets(snap_ref)
    assert "ai_backend/best_catboost_regressor.cbm" in protected
    assert ".github/workflows/sync.yml" in protected
    assert "Dockerfile" in protected
    assert "ai_backend/deep_coach.py" in protected

    stack = extract_repo_tech_stack(snap_ref)
    assert "React 19" in stack and "TypeScript 5.8" in stack and "FastAPI" in stack and "CatBoost" in stack and "Supabase" in stack

    # KKIRI-like scenario: runtime all pass + hygiene fails only -> SPARED + 토스·배민 미니앱급 (내부 정리 권장)
    v_kkiri = compute_verdict(
        ModulesResult(
            crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")],
            leak=[CheckFinding(code="LK-01", passed=True, severity="warning", title="t", detail="d")],
            bounce=[CheckFinding(code="BN-01", passed=True, severity="warning", title="t", detail="d")],
            repo=[res_ref["GH-02"], res_ref["GH-05"]],
        ),
        slop_score=15,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        has_auth=True,
        has_backend=True,
        scan_mode="deep",
    )
    assert v_kkiri.grade == "SPARED"
    assert v_kkiri.headline in grader.SPARED_HYGIENE
    assert "토스" in v_kkiri.benchmark_tier and "내부 정리 권장" in v_kkiri.benchmark_tier
    assert [p.score for p in v_kkiri.pillar_scores] == [25, 25, 25, 23]
    assert v_kkiri.total_score == 98

    fb = build_fallback_hero_turn(
        "https://kkiriplug.com",
        v_kkiri,
        ModulesResult(repo=[res_ref["GH-05"]]),
        stack,
        protected_assets=protected,
    )
    assert fb.cleanup_fix_prompt is not None
    assert "_trash_quarantine/" in fb.cleanup_fix_prompt
    assert "best_catboost_regressor.cbm" in fb.cleanup_fix_prompt

    # Empty static landing ceiling cap: never gets 토스·배민 미니앱급
    v_empty = compute_verdict(
        ModulesResult(
            crash=[
                CheckFinding(code="CR-01", passed=True, status="na", severity="critical", title="t", detail="d"),
                CheckFinding(code="CR-02", passed=True, status="na", severity="critical", title="t", detail="d"),
                CheckFinding(code="CR-03", passed=True, status="pass", severity="warning", title="t", detail="d"),
            ],
            leak=[CheckFinding(code="LK-01", passed=True, status="na", severity="warning", title="t", detail="d")],
            bounce=[CheckFinding(code="BN-01", passed=True, status="pass", severity="warning", title="t", detail="d")],
        ),
        slop_score=10,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        has_auth=False,
        has_backend=False,
    )
    assert v_empty.grade == "SPARED"
    assert v_empty.applicable_count == 2
    assert v_empty.benchmark_tier == "디지털 명함 · 티저 전단지급"

    # Unreferenced >1.5MB file IS flagged in GH-02 (hygiene)
    snap_unref = RepoSnapshot(
        owner="kkiri",
        repo="unref",
        all_paths=[("unused_dump.csv", 5_000_000), ("src/App.tsx", 100)],
        text_files={"src/App.tsx": "export const App = () => null;\n"},
    )
    res_unref = {f.code: f for f in run_repo_checks(snap_unref)}
    assert res_unref["GH-02"].passed is False and res_unref["GH-02"].axis == "hygiene"


def test_proxy_ip_extraction():
    from backend.main import _get_client_ip

    def _req(headers: dict[str, str], host: str = "127.0.0.1"):
        return type("Req", (), {
            "headers": headers,
            "client": type("C", (), {"host": host})(),
        })()

    assert _get_client_ip(_req({"cf-connecting-ip": "203.0.113.5", "x-forwarded-for": "10.0.0.1"})) == "203.0.113.5"
    assert _get_client_ip(_req({"x-forwarded-for": "198.51.100.7, 10.0.0.2"})) == "198.51.100.7"
    assert _get_client_ip(_req({}, host="192.0.2.1")) == "192.0.2.1"


def test_github_only_repo_scan_mode(monkeypatch, tmp_path: Path):
    import json
    from fastapi.testclient import TestClient
    from backend import main
    from backend.engine import mod_repo
    from backend.engine.mod_repo import RepoSnapshot
    from backend.guards.rate_cache import RateCacheStore
    from backend.reporter import hero_patch

    monkeypatch.setattr(main, "rate_cache", RateCacheStore(db_path=tmp_path / "repo_only.db"))

    gemini_calls = 0

    def fail_if_called(*a, **k):
        nonlocal gemini_calls
        gemini_calls += 1
        raise AssertionError("Gemini must not be called in repo-only mode")

    monkeypatch.setattr(hero_patch, "_call_gemini_sync", fail_if_called)

    async def fake_fetch(owner: str, repo: str):
        return RepoSnapshot(
            owner=owner,
            repo=repo,
            all_paths=[
                ("package.json", 200),
                ("src/App.tsx", 300),
                ("src/Card.tsx", 200),
                ("src/components/DeadOld.tsx", 200),
            ],
            text_files={
                "package.json": json.dumps({"dependencies": {"react": "^19.0.0"}}),
                "src/App.tsx": "import { Card } from './Card';\nexport const App = () => <Card />;\n",
                "src/Card.tsx": "export const Card = () => <div />;\n",
                "src/components/DeadOld.tsx": "export const DeadOld = () => <div />;\n",
            },
        )

    monkeypatch.setattr(mod_repo, "fetch_repo_snapshot", fake_fetch)

    client = TestClient(main.app)
    r1 = client.post("/api/scan", json={"url": "", "github_url": "https://github.com/kkiri/demo-one"})
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["status"] == "completed"
    assert d1["scan_mode"] == "repo"
    assert d1["verdict"]["site_profile"] == "GitHub 소스 분석"
    assert d1["verdict"]["grade"] == "SPARED"
    assert len(d1["verdict"]["pillar_scores"]) == 1
    assert d1["verdict"]["pillar_scores"][0]["key"] == "repo"
    assert d1["verdict"]["pillar_scores"][0]["score"] == 23
    assert d1["verdict"]["total_score"] == 92
    assert "React 19" in d1["detected_stack"]

    # Pasting a GitHub repo directly into `url` also auto-routes to repo-only mode
    r2 = client.post("/api/scan", json={"url": "https://github.com/kkiri/demo-two"})
    assert r2.status_code == 200
    assert r2.json()["scan_mode"] == "repo"
    assert gemini_calls == 0


def test_phase2_repo_security_and_console_log_leaks():
    from backend.engine.mod_repo import RepoSnapshot, run_repo_checks
    from backend.guards.rate_cache import DAILY_IP_LIMIT

    assert DAILY_IP_LIMIT == 0

    bad = RepoSnapshot(
        owner="vibe",
        repo="vuln-saas",
        all_paths=[
            ("supabase/migrations/001.sql", 300),
            ("app/api/chat/route.ts", 200),
            ("src/App.tsx", 300),
            ("src/Pay.tsx", 300),
        ],
        text_files={
            "supabase/migrations/001.sql": (
                "CREATE TABLE public.orders (id uuid primary key, amount int);\n"
                "CREATE TABLE public.profiles (id uuid primary key, email text);\n"
                "ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;\n"
                "CREATE POLICY open_profiles ON public.profiles FOR SELECT USING (true);\n"
            ),
            "app/api/chat/route.ts": (
                "import OpenAI from 'openai';\n"
                "export async function POST(req: Request) {\n"
                "  const client = new OpenAI();\n"
                "  return Response.json({ ok: true });\n"
                "}\n"
            ),
            "src/App.tsx": (
                "console.log('user jwt', sessionToken);\n"
                "await supabase.from('profiles').update({ is_admin: true });\n"
            ),
            "src/Pay.tsx": (
                "const toss = loadTossPayments('test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm');\n"
                "toss.requestPayment('카드', { amount: 10000 });\n"
            ),
        },
    )
    res = {f.code: f for f in run_repo_checks(bad)}
    assert res["GH-03"].passed is False and res["GH-03"].axis == "release"
    assert "console.log" in res["GH-03"].title
    assert res["LK-07"].passed is False and res["LK-07"].severity == "critical"
    assert res["LK-08"].passed is False and res["LK-08"].severity == "critical"
    assert res["LK-09"].passed is False and res["LK-09"].severity == "critical"
    assert res["LK-10"].passed is False and res["LK-10"].severity == "warning"

    # Protected LLM route + proper RLS + PG confirm -> pass
    good = RepoSnapshot(
        owner="vibe",
        repo="safe-saas",
        text_files={
            "supabase/migrations/001.sql": (
                "CREATE TABLE public.orders (id uuid primary key);\n"
                "ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;\n"
            ),
            "app/api/chat/route.ts": (
                "import OpenAI from 'openai';\n"
                "export async function POST(req: Request) {\n"
                "  const user = await getUser(req);\n"
                "  await ratelimit.limit(user.id);\n"
                "  return Response.json({ ok: true });\n"
                "}\n"
            ),
        },
    )
    res_ok = {f.code: f for f in run_repo_checks(good)}
    assert res_ok["LK-07"].passed is True
    assert res_ok["LK-08"].passed is True
    assert res_ok["LK-09"].status == "na"
    assert res_ok["LK-10"].status == "na"


def test_phase2_runtime_darkmode_og_crawl_legal_and_console():
    import asyncio
    import socket
    import threading
    import time
    import uvicorn
    from fastapi import FastAPI
    from fastapi.responses import HTMLResponse, PlainTextResponse
    from playwright.async_api import async_playwright
    from backend.engine import mod_bounce, mod_growth, mod_leak

    # 1. GR-01 & GR-02 against mini local app
    mini = FastAPI()

    @mini.get("/")
    def root_bad():
        return HTMLResponse(
            '<html><head><meta name="robots" content="noindex" />'
            '<link rel="canonical" href="http://localhost:3000/" /></head>'
            "<body>Hello</body></html>"
        )

    @mini.get("/robots.txt")
    def robots_bad():
        return PlainTextResponse("User-agent: *\nDisallow: /\n")

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    srv = uvicorn.Server(uvicorn.Config(mini, host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    base = f"http://127.0.0.1:{port}"
    try:
        import httpx
        with httpx.Client(trust_env=False) as c:
            for _ in range(30):
                try:
                    if c.get(f"{base}/robots.txt", timeout=0.3).status_code == 200:
                        break
                except Exception:
                    time.sleep(0.05)

        async def _run_all():
            gr01, raw_head = await mod_growth.check_gr01_raw_og(base, allow_internal_demo=True, demo_origin=base)
            gr02 = await mod_growth.check_gr02_crawl_and_404(base, raw_head, allow_internal_demo=True, demo_origin=base)
            assert gr01.passed is False
            assert gr02.passed is False

            # 2. BN-04 dark mode contrast collapse & LG-01 legal/dummy form + runtime console_logs leak
            async with async_playwright() as p:
                browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
                page = await browser.new_page(viewport={"width": 1280, "height": 800})
                await page.set_content("""
                    <style>
                      body { background: #ffffff; color: #111111; }
                      @media (prefers-color-scheme: dark) { body { background: #0a0a0a; color: #0a0a0a; } }
                    </style>
                    <h1>제목 텍스트</h1><p>본문 설명 문장입니다.</p>
                    <form action="#">
                      <input type="email" placeholder="email" />
                      <label><input type="checkbox" required name="marketing_opt" /> 마케팅 수신 동의</label>
                      <button type="submit">가입</button>
                    </form>
                """)
                bn04 = await mod_bounce.check_bn04_dark_mode(page)
                lg01 = await mod_growth.check_lg01_forms_and_privacy(page)
                assert bn04.passed is False
                assert lg01.passed is False

                ctx_obj = type("DummyCtx", (), {
                    "target_url": "https://a.dev/",
                    "allow_internal_demo": True,
                    "demo_origin": "https://a.dev",
                    "api_requests": [],
                    "responses": [],
                    "js_bundles": [],
                    "inline_scripts": [],
                    "console_logs": ["debug token: sk-proj-abc12345678901234567890"],
                    "blocked_write_urls": set(),
                    "total_bytes": 0,
                })()
                leaks, _, _ = await mod_leak.run_leak_checks(page, ctx_obj)
                lk03 = next(f for f in leaks if f.code == "LK-03")
                assert lk03.passed is False and "console.log" in lk03.detail

                await browser.close()

        asyncio.run(_run_all())
    finally:
        srv.should_exit = True
        t.join(timeout=2.0)


def test_phase3_permalink_og_badge_force_rescan_and_sse(monkeypatch, tmp_path):
    import asyncio
    import json
    import backend.main as main_mod
    from backend.engine import mod_repo
    from backend.guards.rate_cache import RateCacheStore

    temp_store = RateCacheStore(db_path=str(tmp_path / "phase3_test.db"))
    monkeypatch.setattr(main_mod, "rate_cache", temp_store)

    secret_val = "sk-proj-secret99999999999999999999"
    bad_snapshot = mod_repo.RepoSnapshot(
        owner="testowner",
        repo="phase3demo",
        all_paths=[
            ("package.json", 120),
            (".env", 60),
            ("src/index.ts", 140),
        ],
        text_files={
            "package.json": json.dumps({"dependencies": {"react": "^19.0.0"}}),
            ".env": f"OPENAI_API_KEY={secret_val}\n",
            "src/index.ts": f'export const k = "{secret_val}";\nconsole.log("{secret_val}");\n',
        },
    )
    good_snapshot = mod_repo.RepoSnapshot(
        owner="testowner",
        repo="phase3demo",
        all_paths=[
            ("package.json", 120),
            (".gitignore", 40),
            ("src/index.ts", 120),
            ("src/util.ts", 60),
        ],
        text_files={
            "package.json": json.dumps({"dependencies": {"react": "^19.0.0"}}),
            ".gitignore": ".env\nnode_modules\n",
            "src/index.ts": 'import { greet } from "./util";\nexport const msg = greet();\n',
            "src/util.ts": 'export const greet = () => "ok";\n',
        },
    )
    current_state = {"snap": bad_snapshot}

    async def _fake_fetch(owner: str, repo: str):
        return current_state["snap"]

    monkeypatch.setattr(mod_repo, "fetch_repo_snapshot", _fake_fetch)

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://antihero.local") as client:
            # 1. Initial repo scan
            r1 = await client.post(
                "/api/scan",
                json={"url": "", "github_url": "https://github.com/testowner/phase3demo"},
            )
            assert r1.status_code == 200
            d1 = r1.json()
            assert d1["status"] == "completed"
            assert d1["cached"] is False
            assert d1["scan_id"]
            assert d1["before_after"] is None
            old_id = d1["scan_id"]
            old_grade = d1["verdict"]["grade"]
            old_score = d1["verdict"]["total_score"]
            assert old_grade in ("DOA", "BLEEDING")

            # 2. Public report API masks sensitive secret evidence
            rep = await client.get(f"/api/reports/{old_id}")
            assert rep.status_code == 200
            assert secret_val not in rep.text
            rep_json = rep.json()
            gh01 = next(f for f in rep_json["modules"]["repo"] if f["code"] == "GH-01")
            assert gh01["passed"] is False
            assert "마스킹" in gh01["evidence_selector"]

            # 3. Permalink HTML injects dynamic OG tags
            perm = await client.get(f"/r/{old_id}")
            assert perm.status_code == 200
            assert 'property="og:title"' in perm.text
            assert f"http://antihero.local/api/og/{old_id}.png" in perm.text
            assert "summary_large_image" in perm.text
            assert secret_val not in perm.text

            # 4. OG PNG + Badge SVG endpoints
            og = await client.get(f"/api/og/{old_id}.png")
            assert og.status_code == 200
            assert og.headers["content-type"].startswith("image/png")
            assert og.content[:4] == b"\x89PNG"

            svg1 = await client.get(f"/api/badge/{old_id}.svg")
            assert svg1.status_code == 200
            assert "image/svg+xml" in svg1.headers["content-type"]
            assert "ANTI-HERO" in svg1.text and old_grade in svg1.text

            # 5. Switch snapshot to clean repo; cached call without force returns old result
            current_state["snap"] = good_snapshot
            r_cached = await client.post(
                "/api/scan",
                json={"url": "", "github_url": "https://github.com/testowner/phase3demo"},
            )
            assert r_cached.json()["cached"] is True

            # 6. Force rescan via SSE stream with prev_scan_id -> Before -> After improvement
            stages: list[dict] = []
            streamed_result: dict | None = None
            async with client.stream(
                "POST",
                "/api/scan/stream",
                json={
                    "url": "",
                    "github_url": "https://github.com/testowner/phase3demo",
                    "force": True,
                    "prev_scan_id": old_id,
                },
            ) as sresp:
                assert sresp.status_code == 200
                assert "text/event-stream" in sresp.headers["content-type"]
                raw_text = (await sresp.aread()).decode("utf-8")
                for block in raw_text.strip().split("\n\n"):
                    ev_name = ""
                    data_val = ""
                    for ln in block.splitlines():
                        if ln.startswith("event:"):
                            ev_name = ln[6:].strip()
                        elif ln.startswith("data:"):
                            data_val = ln[5:].strip()
                    if ev_name == "stage" and data_val:
                        stages.append(json.loads(data_val))
                    elif ev_name == "result" and data_val:
                        streamed_result = json.loads(data_val)

            assert len(stages) >= 2
            assert streamed_result is not None
            assert streamed_result["cached"] is False
            assert streamed_result["scan_id"] != old_id
            assert streamed_result["verdict"]["grade"] == "SPARED"
            ba = streamed_result["before_after"]
            assert ba is not None
            assert ba["prev_grade"] == old_grade
            assert ba["prev_score"] == old_score
            assert ba["grade_improved"] is True
            assert ba["score_delta"] > 0

            # 7. SPARED README badge uses green color
            svg2 = await client.get(f"/api/badge/{streamed_result['scan_id']}.svg")
            assert svg2.status_code == 200
            assert "SPARED" in svg2.text and "#16a34a" in svg2.text

    asyncio.run(_run())


def test_false_positive_fixes_lk08_gr02_gh02():
    import asyncio
    import socket
    import threading
    import time
    import uvicorn
    from fastapi import FastAPI
    from fastapi.responses import HTMLResponse, PlainTextResponse
    from backend.engine import mod_growth
    from backend.engine.grader import compute_verdict
    from backend.engine.mod_repo import RepoSnapshot, run_repo_checks
    from backend.models import CheckFinding, ModulesResult

    # 1. LK-08: multi-line nested-brace useEffect with [] + static /data/*.json must NOT false-positive
    spa_ok = RepoSnapshot(
        owner="vibe",
        repo="kkiri-spa",
        all_paths=[
            ("src/HomeDashboard.tsx", 600),
            ("ai_backend/main.py", 300),
            ("ai_backend/best_catboost_regressor.cbm", 4_500_000),
        ],
        text_files={
            "ai_backend/main.py": "model = load_model('best_catboost_regressor.cbm')\n",
            "src/HomeDashboard.tsx": (
                "import { useEffect } from 'react';\n"
                "export function HomeDashboard({ isEn, marketManuallyPicked, current }: any) {\n"
                "  useEffect(() => {\n"
                "    if (isEn) { setLocale('en'); }\n"
                "  }, [isEn, marketManuallyPicked]);\n"
                "  useEffect(() => {\n"
                "    let cancelled = false;\n"
                "    fetch('/data/live-charts.json')\n"
                "      .then((r) => r.json())\n"
                "      .then((d) => { if (!cancelled) setCharts(d); });\n"
                "    return () => { cancelled = true; };\n"
                "  }, []);\n"
                "  useEffect(() => {\n"
                "    if (!current?.id) return;\n"
                "    fetch('/api/tracks/' + current.id);\n"
                "  }, [current?.id]);\n"
                "  return null;\n"
                "}\n"
            ),
        },
    )
    res_spa = {f.code: f for f in run_repo_checks(spa_ok)}
    assert res_spa["LK-08"].passed is True
    assert "실사용 대용량 파일" in res_spa["GH-02"].detail
    assert "Git LFS 분리 권장" in res_spa["GH-02"].detail

    # Static /data/*.json fetch EVEN without deps should not trigger AI billing loop,
    # whereas dynamic /api/* fetch without deps MUST still trigger LK-08
    static_only_no_deps = RepoSnapshot(
        owner="vibe",
        repo="static-fetch",
        all_paths=[("src/Chart.tsx", 200)],
        text_files={
            "src/Chart.tsx": "useEffect(() => { fetch('/data/live-charts.json'); });\n",
        },
    )
    assert {f.code: f for f in run_repo_checks(static_only_no_deps)}["LK-08"].passed is True

    real_loop = RepoSnapshot(
        owner="vibe",
        repo="real-loop",
        all_paths=[("src/Chat.tsx", 200)],
        text_files={
            "src/Chat.tsx": "useEffect(() => {\n  fetch('/api/chat');\n});\n",
        },
    )
    assert {f.code: f for f in run_repo_checks(real_loop)}["LK-08"].passed is False

    # 2. GR-02: SPA catch-all returning 200 index.html without disallow/noindex -> non-blocking hygiene/info
    spa = FastAPI()

    @spa.get("/robots.txt")
    def robots_ok():
        return PlainTextResponse("User-agent: *\nAllow: /\n")

    @spa.get("/{full_path:path}")
    def spa_catch_all(full_path: str):
        return HTMLResponse("<html><head><title>App</title></head><body><div id='root'></div></body></html>")

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    srv = uvicorn.Server(uvicorn.Config(spa, host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    base = f"http://127.0.0.1:{port}"
    try:
        with httpx.Client(trust_env=False) as c:
            for _ in range(30):
                try:
                    if c.get(f"{base}/robots.txt", timeout=0.3).status_code == 200:
                        break
                except Exception:
                    time.sleep(0.05)

        gr02 = asyncio.run(mod_growth.check_gr02_crawl_and_404(base, "<head><title>App</title></head>", allow_internal_demo=True, demo_origin=base))
        assert gr02.passed is False
        assert gr02.axis == "hygiene"
        assert gr02.severity == "info"
        assert "SPA Soft-404" in gr02.title

        v = compute_verdict(
            ModulesResult(
                crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")],
                leak=[CheckFinding(code="LK-01", passed=True, severity="warning", title="t", detail="d")],
                bounce=[CheckFinding(code="BN-01", passed=True, severity="warning", title="t", detail="d"), gr02],
            ),
            slop_score=5,
            extra_api_calls=0,
            wasted_bandwidth_gb=0.0,
        )
        assert v.grade == "SPARED"
    finally:
        srv.should_exit = True
        t.join(timeout=2.0)








