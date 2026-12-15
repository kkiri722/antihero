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



