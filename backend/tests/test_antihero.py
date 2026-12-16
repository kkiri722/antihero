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

    # Normalizes trailing slash and hits within 15s burst window
    hit = store.get_cached("https://example-vibe.dev", now=1010.0)
    assert hit is not None
    assert hit["status"] == "completed"

    # Expires after 15s
    miss = store.get_cached("https://example-vibe.dev", now=1016.0)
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
        target_platform="mobile",
    )
    v2 = compute_verdict(
        bn_only, slop_score=45, extra_api_calls=0, wasted_bandwidth_gb=0.0,
        seed="https://chongmubot.vercel.app/", duration_sec=7.8, intercepted_writes=0,
        target_platform="mobile",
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

    # Multi-defect dynamic 3-4 line stacking + LLM newline preservation
    multi = ModulesResult(
        crash=[
            CheckFinding(code="CR-01", passed=False, severity="critical", title="광클 중복", detail="d"),
            CheckFinding(code="CR-02", passed=False, severity="warning", title="입력 폭탄", detail="d"),
        ],
        leak=[CheckFinding(code="LK-06", passed=False, severity="warning", title="보안 헤더", detail="d")],
        bounce=[CheckFinding(code="BN-01", passed=False, severity="warning", title="모바일", detail="d")],
    )
    v_multi = compute_verdict(multi, slop_score=20, extra_api_calls=0, wasted_bandwidth_gb=0.0, seed="https://m.dev")
    multi_lines = v_multi.headline.splitlines()
    assert 3 <= len(multi_lines) <= 4
    assert "배포 금지" in multi_lines[-1]

    from backend.reporter import hero_patch
    parsed_4 = hero_patch._parse_copy_json(
        '{"headline":"1줄 팩트\\n2줄 타격\\n3줄 경고\\n4줄 봉인 각\\n5줄 컷","briefing_lines":["a","b","c"]}'
    )
    assert parsed_4 is not None and len(parsed_4["headline"].splitlines()) == 4


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_live_e2e_demo_scan_and_write_interception(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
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
            hl = data["verdict"]["headline"]
            assert (hl in grader.HEADLINE_POOL["LK-03"]) or (len(hl.splitlines()) >= 3 and "API 키" in hl)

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

    # 1. Weighted 100-pt scoring + 10-band tiers + safety caps
    spared = compute_verdict(
        ModulesResult(crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")]),
        slop_score=90,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        has_backend=True,
    )
    assert spared.grade == "SPARED"
    assert spared.design_score == 1
    assert spared.total_score == 91
    assert spared.benchmark_tier == "상용 출시 가능 · A+"

    # CR-03 warn + BN-03 warn -> BLEEDING capped <= 89
    warn_two = compute_verdict(
        ModulesResult(
            crash=[CheckFinding(code="CR-03", passed=False, severity="warning", title="에셋", detail="d")],
            bounce=[CheckFinding(code="BN-03", passed=False, severity="warning", title="FCP", detail="FCP 3.4초 · 경미 지연")],
        ),
        slop_score=10,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        has_backend=True,
    )
    assert warn_two.grade == "BLEEDING"
    assert warn_two.total_score <= 89
    assert warn_two.site_profile == "데이터·폼 앱"

    # LK-06 warning branches by site profile (static < backend < auth penalty on security pillar, capped <= 89)
    lk06_mod = ModulesResult(leak=[CheckFinding(code="LK-06", passed=False, severity="warning", title="보안", detail="보안 헤더 2종 누락")])
    v_static = compute_verdict(lk06_mod, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_auth=False, has_backend=False)
    v_backend = compute_verdict(lk06_mod, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_auth=False, has_backend=True)
    v_auth = compute_verdict(lk06_mod, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_auth=True, has_backend=True)
    assert v_auth.pillar_scores[0].score < v_backend.pillar_scores[0].score < v_static.pillar_scores[0].score
    assert v_auth.total_score < v_backend.total_score <= 89 and v_static.total_score <= 89
    assert v_static.site_profile == "정적·랜딩 앱"
    assert v_backend.site_profile == "데이터·폼 앱"
    assert v_auth.site_profile == "인증·백엔드 앱"

    # Non-security DOA caps total_score at 39; security critical caps at 24
    doa_single = compute_verdict(
        ModulesResult(crash=[CheckFinding(code="CR-01", passed=False, severity="critical", title="t", detail="d")]),
        slop_score=0,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        has_backend=True,
    )
    assert doa_single.grade == "DOA"
    assert doa_single.total_score <= 39
    assert doa_single.benchmark_tier == "배포 차단 · 즉사"

    doa_sec = compute_verdict(
        ModulesResult(leak=[CheckFinding(code="LK-03", passed=False, severity="critical", title="t", detail="d")]),
        slop_score=0,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        has_backend=True,
    )
    assert doa_sec.grade == "DOA"
    assert doa_sec.total_score <= 24
    assert doa_sec.benchmark_tier == "로컬 PC 봉인 · 긴급 대피"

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
    assert v_doa.grade == "DOA" and v_doa.benchmark_tier == "로컬 PC 봉인 · 긴급 대피"
    assert v_doa.total_score <= 24 and len(v_doa.pillar_scores) == 5
    assert v_hygiene_only.grade == "SPARED" and v_hygiene_only.hygiene_issue_count == 2
    assert "정리 권장" in v_hygiene_only.benchmark_tier
    assert v_hygiene_only.pillar_scores[3].max_score == 15 and v_hygiene_only.total_score >= 95
    assert v_release_warn.grade == "BLEEDING" and v_release_warn.total_score <= 89
    assert v_ok.grade == "SPARED" and "상용" in v_ok.benchmark_tier and v_ok.total_score == 99

    # Zero-LLM guarantee: generate_hero_turn must NOT include modules.repo in Gemini facts JSON
    hero_patch._COPY_CACHE.clear()
    hero_patch._GEMINI_COOLDOWN_UNTIL = 0.0
    hero_patch._OPENAI_COOLDOWN_UNTIL = 0.0
    captured_facts: list[str] = []

    def fake_gemini(fact_json: str):
        captured_facts.append(fact_json)
        return {"headline": "퍼블릭 레포에 비밀 키가 뚫려 있어.", "briefing_lines": ["1", "2", "3"]}

    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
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
    assert turn.headline == "퍼블릭 레포에 비밀 키가 뚫려 있어."
    assert turn.briefing_lines == ["1", "2", "3"]
    assert "GH-01" in turn.agent_fix_prompt
    assert "DO_NOT_TOUCH" in turn.agent_fix_prompt
    assert "best_catboost_regressor.cbm" in turn.agent_fix_prompt
    assert "바로 코드 수정 금지" in turn.agent_fix_prompt
    assert "영역별 점수" in turn.agent_fix_prompt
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

    # KKIRI-like scenario: runtime all pass + hygiene fails only -> SPARED + 상용 출시 가능 · A+ (정리 권장)
    v_kkiri = compute_verdict(
        ModulesResult(
            crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")],
            leak=[CheckFinding(code="LK-01", passed=True, severity="warning", title="t", detail="d")],
            bounce=[CheckFinding(code="BN-01", passed=True, severity="warning", title="t", detail="d")],
            repo=[res_ref["GH-02"], res_ref["GH-05"]],
        ),
        slop_score=10,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        has_auth=True,
        has_backend=True,
        scan_mode="deep",
    )
    assert v_kkiri.grade == "SPARED"
    assert v_kkiri.headline in grader.SPARED_HYGIENE
    assert "상용" in v_kkiri.benchmark_tier and "정리 권장" in v_kkiri.benchmark_tier
    assert [p.score for p in v_kkiri.pillar_scores] == [30, 30, 15, 14, 9]
    assert v_kkiri.total_score == 95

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
    assert len(d1["verdict"]["pillar_scores"]) == 2
    assert [p["key"] for p in d1["verdict"]["pillar_scores"]] == ["leak", "repo"]
    assert d1["verdict"]["pillar_scores"][0]["score"] == 60
    assert d1["verdict"]["pillar_scores"][1]["score"] == 38
    assert d1["verdict"]["total_score"] == 95
    assert "런타임 URL 미검증" in d1["verdict"]["benchmark_tier"]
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
            "src/Chat.tsx": "useEffect(() => {\n  fetch('/api/chat').then(r => r.json()).then(setMsgs);\n});\n",
        },
    )
    assert {f.code: f for f in run_repo_checks(real_loop)}["LK-08"].passed is False

    # JSX apostrophe earlier in file, read-only fetch without setState, and ref guard must NOT false-positive LK-08
    jsx_apostrophe_safe = RepoSnapshot(
        owner="vibe",
        repo="jsx-ok",
        all_paths=[("src/CommunityView.tsx", 500), ("src/AlbumCoverStudio.jsx", 500)],
        text_files={
            "src/CommunityView.tsx": (
                "export function CommunityView() {\n"
                "  const banner = <p>It's ready for creators!</p>;\n"
                "  useEffect(() => { fetch('/api/feed').then(r => r.json()).then(setFeed); }, []);\n"
                "  useEffect(() => { fetch('/api/ping'); });\n"
                "  return banner;\n"
                "}\n"
            ),
            "src/AlbumCoverStudio.jsx": (
                "export function AlbumCoverStudio() {\n"
                "  useEffect(() => {\n"
                "    if (loadedRef.current) return;\n"
                "    loadedRef.current = true;\n"
                "    fetch('/api/studio/presets').then(r => r.json()).then(setPresets);\n"
                "  });\n"
                "  return <div>Don't stop</div>;\n"
                "}\n"
            ),
        },
    )
    assert {f.code: f for f in run_repo_checks(jsx_apostrophe_safe)}["LK-08"].passed is True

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




def test_v2_weighted_scoring_slop_and_fair_budgets():
    import asyncio
    from playwright.async_api import async_playwright
    from backend.engine import grader, mod_leak, mod_slop
    from backend.models import CheckFinding, ModulesResult

    # 1. LK-08 warning uses loop headline, NOT AI key leak headline
    lk08_warn = CheckFinding(
        code="LK-08",
        passed=False,
        severity="warning",
        title="무인증 AI 프록시·과금 루프",
        detail="useEffect 루프 의심",
    )
    v_lk08 = compute_verdict(ModulesResult(repo=[lk08_warn]), slop_score=10, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="deep")
    assert v_lk08.headline in grader.LK08_LOOP_HEADLINES
    assert "공짜로" not in v_lk08.headline

    # 2. 10-band tier precision across score thresholds
    v_s = compute_verdict(ModulesResult(), slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, has_backend=True)
    assert v_s.total_score == 100 and v_s.benchmark_tier == "상용 프로덕션 · S"

    # 3. mod_slop v2: AI template (API badges, subtitles, emojis, purple gradient) vs custom craft (folder tabs + tokens)
    async def _run():
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
            page = await browser.new_page(viewport={"width": 1280, "height": 800})

            await page.set_content("""
                <style>
                    body { font-family: Arial, sans-serif; }
                    .hero { text-align: center; background: linear-gradient(90deg, rgb(99,102,241), rgb(168,85,247)); }
                    .grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
                    .card { border-radius: 24px; border: 1px solid #333; width: 240px; height: 120px; background: #111; }
                    .pill { height: 28px; display: inline-block; }
                </style>
                <div class="hero">
                    <span class="pill">API 연결됨 ACTIVE</span>
                    <span class="pill">[PRE-LAUNCH SYSTEM]</span>
                    <span class="pill">01 / KEY FEATURES</span>
                    <h1>✨ 차세대 올인원 AI 솔루션 🚀⚡</h1>
                    <p>지금 무료로 시작하고 10배 빠르게 혁신하는 경험을 만나보세요 🔥💡🎯🎉🌟</p>
                </div>
                <div class="grid3">
                    <div class="card"><span>💎 Fast</span></div>
                    <div class="card"><span>🤖 Smart</span></div>
                    <div class="card"><span>✅ Easy</span></div>
                </div>
            """)
            slop_ai, score_ai = await mod_slop.run_slop_checks(page)
            design_ai = mod_slop.extract_design_score(slop_ai, score_ai)
            sl04_ai = next(f for f in slop_ai if f.code == "SL-04")
            assert sl04_ai.passed is False
            assert design_ai <= 4

            await page.set_content("""
                <link rel="icon" href="/logo.png" />
                <style>
                    :root {
                        --c1:#080808; --c2:#111; --c3:#fff; --c4:#f5c542;
                        --c5:#222; --c6:#333; --c7:#444; --c8:#555;
                    }
                    body { font-family: "Noto Sans KR", sans-serif; font-size: 16px; word-break: keep-all; }
                    h1 { font-family: "Space Grotesk", sans-serif; font-size: 42px; }
                    .folder-tab { border-top-left-radius: 10px; border-bottom-left-radius: 0px; width: 120px; height: 40px; }
                </style>
                <div role="tablist" class="folder-tab"><button role="tab">폴더</button></div>
                <svg width="80" height="80"><rect width="80" height="80"/><circle cx="40" cy="40" r="20"/><path d="M0 0 L80 80"/></svg>
                <h1>배포 전에 먼저 부숴주는 실전 검문소</h1>
                <p style="word-break: keep-all;">불필요한 장식 대신 본질만 남긴 개성 있는 작업 화면입니다.</p>
                <span style="font-variant-numeric: tabular-nums;">95점</span>
            """)
            slop_craft, score_craft = await mod_slop.run_slop_checks(page)
            design_craft = mod_slop.extract_design_score(slop_craft, score_craft)
            assert design_craft >= 8 and design_craft > design_ai

            # 4. LK-02 site-profile fair budgets: 2.5MB bundle fails 정적·랜딩(2.0MB) but passes 인증·백엔드(6.5MB)
            dummy_ctx = type("C", (), {
                "target_url": "https://a.dev/",
                "api_requests": [],
                "blocked_write_urls": set(),
                "responses": [{"url": "https://a.dev/hero.jpg", "resource_type": "image", "size_bytes": 700 * 1024, "status": 200}],
                "total_bytes": int(2.5 * 1024 * 1024),
                "js_bundles": [],
                "inline_scripts": [],
                "allow_internal_demo": False,
                "demo_origin": "",
                "doc_headers": {"x-content-type-options": "nosniff", "x-frame-options": "DENY", "strict-transport-security": "max-age=1"},
                "same_origin_headers": [],
                "set_cookie_headers": [],
            })()
            leaks_static, _, _ = await mod_leak.run_leak_checks(page, dummy_ctx, site_profile="정적·랜딩 앱")
            leaks_auth, _, _ = await mod_leak.run_leak_checks(page, dummy_ctx, site_profile="인증·백엔드 앱")
            lk02_static = next(f for f in leaks_static if f.code == "LK-02")
            lk02_auth = next(f for f in leaks_auth if f.code == "LK-02")
            assert lk02_static.passed is False
            assert lk02_auth.passed is True

            await browser.close()

    asyncio.run(_run())


def test_cr01_proper_loading_lock_passes():
    import asyncio
    from fastapi import FastAPI
    from fastapi.responses import HTMLResponse, JSONResponse
    from backend.engine.browser_runner import ScanPolicy, _run_scan_inner

    mini = FastAPI()

    @mini.get("/")
    def index():
        return HTMLResponse("""<!doctype html>
<html><head><title>Safe Pay</title><meta property="og:title" content="Safe Pay"/><meta property="og:image" content="/ok.png"/></head>
<body>
  <form id="f"><input type="number" id="amt" /><button id="pay-btn" type="submit">결제하기</button></form>
  <div id="status">대기</div>
  <script>
    const btn = document.getElementById('pay-btn');
    document.getElementById('f').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (btn.disabled) return;
      btn.disabled = true;
      document.getElementById('status').textContent = '처리중...';
      try {
        await fetch('/api/pay', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({amount: 1000}) });
      } finally {
        btn.disabled = false;
        document.getElementById('status').textContent = '요청 처리됨';
      }
    });
  </script>
</body></html>""")

    @mini.get("/ok.png")
    def ok_png():
        from io import BytesIO
        from PIL import Image
        from fastapi.responses import Response
        buf = BytesIO()
        Image.new("RGB", (40, 40), (20, 120, 80)).save(buf, format="PNG")
        return Response(content=buf.getvalue(), media_type="image/png")

    @mini.post("/api/pay")
    def real_pay():
        return JSONResponse({"ok": True})

    port = _free_port()
    srv = uvicorn.Server(uvicorn.Config(mini, host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    base = f"http://127.0.0.1:{port}"
    try:
        with httpx.Client(trust_env=False) as c:
            for _ in range(30):
                try:
                    if c.get(f"{base}/", timeout=0.4).status_code == 200:
                        break
                except Exception:
                    time.sleep(0.05)

        policy = ScanPolicy(mode="local_mcp", allow_private_ip=True, write_mock_delay_ms=1100, max_duration_sec=15.0)
        modules, verdict, _, intercepted_writes, _, _ = asyncio.run(
            _run_scan_inner(f"{base}/", allow_internal_demo=True, demo_origin=base, policy=policy)
        )
        by_code = {f.code: f for f in modules.crash}
        assert by_code["CR-01"].passed is True
        assert by_code["CR-05"].passed is True
        assert intercepted_writes <= 2  # at most 1 from CR-05 + 1 from CR-01
    finally:
        srv.should_exit = True
        t.join(timeout=2.0)




def test_cr01_no_debounce_fails_critical():
    import asyncio
    from fastapi import FastAPI
    from fastapi.responses import HTMLResponse, JSONResponse
    from backend.engine.browser_runner import ScanPolicy, _run_scan_inner

    mini = FastAPI()

    @mini.get("/")
    def index():
        return HTMLResponse("""<!doctype html>
<html><head><title>Unsafe Pay</title><meta property="og:title" content="Unsafe"/><meta property="og:image" content="/ok.png"/></head>
<body>
  <button id="pay-btn" type="button">바로 결제</button>
  <script>
    document.getElementById('pay-btn').addEventListener('click', () => {
      fetch('/api/pay', { method: 'POST', body: '{}' });
    });
  </script>
</body></html>""")

    @mini.post("/api/pay")
    def pay_ep():
        return JSONResponse({"ok": True})

    port = _free_port()
    srv = uvicorn.Server(uvicorn.Config(mini, host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    base = f"http://127.0.0.1:{port}"
    try:
        with httpx.Client(trust_env=False) as c:
            for _ in range(30):
                try:
                    if c.get(f"{base}/", timeout=0.4).status_code == 200:
                        break
                except Exception:
                    time.sleep(0.05)

        policy = ScanPolicy(mode="local_mcp", allow_private_ip=True, write_mock_delay_ms=1100, max_duration_sec=15.0)
        modules, verdict, _, intercepted_writes, _, _ = asyncio.run(
            _run_scan_inner(f"{base}/", allow_internal_demo=True, demo_origin=base, policy=policy)
        )
        cr01 = next(f for f in modules.crash if f.code == "CR-01")
        assert cr01.passed is False and cr01.severity == "critical"
        assert intercepted_writes == 5
        assert verdict.grade == "DOA"
        assert verdict.total_score <= 39
        assert verdict.benchmark_tier == "배포 차단 · 즉사"
    finally:
        srv.should_exit = True
        t.join(timeout=2.0)




def test_gh01_triggers_24_point_security_cap():
    v = compute_verdict(
        ModulesResult(
            crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")],
            leak=[CheckFinding(code="LK-01", passed=True, severity="warning", title="t", detail="d")],
            bounce=[CheckFinding(code="BN-01", passed=True, severity="warning", title="t", detail="d")],
            repo=[
                CheckFinding(code="GH-01", passed=False, axis="release", severity="critical", title=".env 키 노출", detail="d"),
            ],
        ),
        slop_score=0,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        has_auth=True,
        scan_mode="deep",
    )
    assert v.grade == "DOA"
    assert v.total_score <= 24
    assert v.benchmark_tier == "로컬 PC 봉인 · 긴급 대피"


def test_hygiene_cannot_enter_s_tier():
    v = compute_verdict(
        ModulesResult(
            crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="t", detail="d")],
            leak=[CheckFinding(code="LK-01", passed=True, severity="warning", title="t", detail="d")],
            bounce=[CheckFinding(code="BN-01", passed=True, severity="warning", title="t", detail="d")],
            repo=[
                CheckFinding(code="GH-02", passed=False, axis="hygiene", severity="info", title="고아 파일", detail="d"),
            ],
            slop=[
                CheckFinding(code="SL-05", passed=True, axis="slop", severity="info", title="개성", detail="10/10", metric="10/10점"),
            ],
        ),
        slop_score=0,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        has_auth=True,
        scan_mode="deep",
    )
    assert v.grade == "SPARED"
    assert v.total_score == 95
    assert v.benchmark_tier == "상용 출시 가능 · A+ (정리 권장)"


def test_skipped_budget_cannot_cheat_score():
    # Overall coverage ~0.65 (< 0.80) even when every executed check passed
    v = compute_verdict(
        ModulesResult(
            crash=[
                CheckFinding(code="CR-01", passed=True, status="skipped", severity="critical", title="t", detail="d"),
                CheckFinding(code="CR-02", passed=True, status="skipped", severity="critical", title="t", detail="d"),
                CheckFinding(code="CR-03", passed=True, status="pass", severity="critical", title="t", detail="d"),
                CheckFinding(code="CR-04", passed=True, status="pass", severity="warning", title="t", detail="d"),
                CheckFinding(code="CR-05", passed=True, status="skipped", severity="warning", title="t", detail="d"),
            ],
            leak=[
                CheckFinding(code="LK-01", passed=True, status="pass", severity="warning", title="t", detail="d"),
                CheckFinding(code="LK-03", passed=True, status="pass", severity="critical", title="t", detail="d"),
                CheckFinding(code="LK-04", passed=True, status="pass", severity="critical", title="t", detail="d"),
                CheckFinding(code="LK-05", passed=True, status="pass", severity="critical", title="t", detail="d"),
            ],
            bounce=[
                CheckFinding(code="BN-01", passed=True, status="pass", severity="warning", title="t", detail="d"),
                CheckFinding(code="BN-03", passed=True, status="skipped", severity="warning", title="t", detail="d"),
            ],
            slop=[
                CheckFinding(code="SL-05", passed=True, axis="slop", severity="info", title="개성", detail="10/10", metric="10/10점"),
            ],
        ),
        slop_score=0,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        has_backend=True,
        scan_mode="quick",
    )
    assert v.total_score <= 77
    assert "B" in v.benchmark_tier and "일부 검문 생략" in v.benchmark_tier


def test_v2_1_fp_fixes_rsc_spa_admin_sourcemap_and_gh04():
    import asyncio
    from fastapi import FastAPI
    from fastapi.responses import HTMLResponse
    from backend.engine import mod_leak
    from backend.engine.mod_repo import RepoSnapshot, run_repo_checks

    # 1. LK-05 Next.js App Router self.__next_f.push RSC secret detection
    rsc_payload = 'self.__next_f.push([1,"0:{\\"service_role\\":\\"super_live_secret_token_998877\\"}"])'
    f_rsc = mod_leak.check_lk05_payload_and_sdk(
        [{"url": "https://app.dev/ (inline)", "text": rsc_payload}],
        "",
        "https://app.dev/",
    )
    assert f_rsc.passed is False and f_rsc.severity == "critical" and "self.__next_f" in f_rsc.detail

    # 2. GH-04: client hardcoded fetch('http://localhost:8000/api') -> release warning
    gh04_snap = RepoSnapshot(
        owner="vibe",
        repo="gh04-client",
        all_paths=[("src/Pay.tsx", 200)],
        text_files={
            "src/Pay.tsx": "export async function go(){ return fetch('http://localhost:8000/api/pay'); }\n",
        },
    )
    res_gh04 = {f.code: f for f in run_repo_checks(gh04_snap)}
    assert res_gh04["GH-04"].passed is False and res_gh04["GH-04"].axis == "release" and res_gh04["GH-04"].severity == "warning"

    # 3. LK-09: /admin returning identical SPA empty shell passes cleanly
    spa = FastAPI()
    shell_html = '<!doctype html><html><head><script src="/assets/index-abc.js"></script></head><body><div id="root"></div><div>Admin Dashboard</div></body></html>'

    @spa.get("/admin")
    def admin_spa():
        return HTMLResponse(shell_html + "<!-- admin route -->" * 20)

    port = _free_port()
    srv = uvicorn.Server(uvicorn.Config(spa, host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    base = f"http://127.0.0.1:{port}"
    try:
        with httpx.Client(trust_env=False) as c:
            for _ in range(30):
                try:
                    if c.get(f"{base}/admin", timeout=0.4).status_code == 200:
                        break
                except Exception:
                    time.sleep(0.05)

        ctx_spa = type("C", (), {
            "target_url": f"{base}/",
            "policy": type("P", (), {"allow_private_ip": True})(),
            "allow_internal_demo": False,
            "js_bundles": [{"url": f"{base}/assets/index-abc.js", "text": "const r = '/admin';"}],
            "inline_scripts": [],
            "root_html": shell_html,
            "responses": [{"resource_type": "document", "size_bytes": len(shell_html)}],
        })()
        f_lk09 = asyncio.run(mod_leak.check_lk09_hidden_admin(ctx_spa))
        assert f_lk09.passed is True
    finally:
        srv.should_exit = True
        t.join(timeout=2.0)




def test_ws_selective_block_and_runtime_lk07_pii():
    from backend.engine import mod_leak
    from backend.engine.mod_repo import RepoSnapshot, run_repo_checks

    # 1. Runtime passive PII array leak in Supabase JSON -> LK-07 critical
    ctx_leak = type("C", (), {
        "baas_json_bodies": [{
            "url": "https://abc.supabase.co/rest/v1/profiles?select=*",
            "status": 200,
            "text": '[{"id":1,"email":"alice@example.com","billing_key":"bk_111"},{"id":2,"email":"bob@example.com","billing_key":"bk_222"}]',
        }],
    })()
    f_pii = mod_leak.check_lk07_runtime_baas_pii(ctx_leak)
    assert f_pii.passed is False and f_pii.severity == "critical" and f_pii.status == "fail"

    # 2. Public non-PII JSON or single contact record passes cleanly
    ctx_ok = type("C", (), {
        "baas_json_bodies": [{
            "url": "https://abc.supabase.co/rest/v1/posts?select=*",
            "status": 200,
            "text": '[{"id":1,"title":"Hello","email":"support@site.dev"},{"id":2,"title":"World","email":"support@site.dev"}]',
        }],
    })()
    f_ok = mod_leak.check_lk07_runtime_baas_pii(ctx_ok)
    assert f_ok.passed is True and f_ok.status == "pass"

    # 3. SQL user_metadata / raw_user_meta_data in RLS CREATE POLICY -> LK-07 critical
    sql_snap = RepoSnapshot(
        owner="vibe",
        repo="rls-meta",
        all_paths=[("supabase/migrations/001.sql", 200)],
        text_files={
            "supabase/migrations/001.sql": (
                "CREATE TABLE public.orders (id uuid primary key, role text);\n"
                "ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;\n"
                "CREATE POLICY \"adm\" ON public.orders FOR ALL USING ((auth.jwt() -> 'user_metadata' ->> 'role') = 'admin');\n"
            )
        },
    )
    res = {f.code: f for f in run_repo_checks(sql_snap)}
    assert res["LK-07"].passed is False and "user_metadata" in res["LK-07"].detail


def test_lk11_nextjs_server_action_auth():
    from backend.engine.grader import compute_verdict
    from backend.engine.mod_repo import RepoSnapshot, run_repo_checks
    from backend.models import ModulesResult

    bad_snap = RepoSnapshot(
        owner="vibe",
        repo="sa-unauth",
        all_paths=[("app/actions.ts", 200)],
        text_files={
            "app/actions.ts": (
                "'use server'\n"
                "export async function updatePrice(id: string, price: number) {\n"
                "  await db.from('items').update({ price }).eq('id', id);\n"
                "}\n"
            )
        },
    )
    res_bad = {f.code: f for f in run_repo_checks(bad_snap)}
    assert res_bad["LK-11"].passed is False and res_bad["LK-11"].severity == "critical"

    verdict = compute_verdict(ModulesResult(repo=[res_bad["LK-11"]]), slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="repo")
    assert verdict.grade == "DOA" and verdict.total_score <= 24

    good_snap = RepoSnapshot(
        owner="vibe",
        repo="sa-auth",
        all_paths=[("app/actions.ts", 200)],
        text_files={
            "app/actions.ts": (
                "'use server'\n"
                "export async function updatePrice(id: string, price: number) {\n"
                "  const { data: { user } } = await supabase.auth.getUser();\n"
                "  if (!user) throw new Error('Unauthorized');\n"
                "  await db.from('items').update({ price }).eq('id', id);\n"
                "}\n"
            )
        },
    )
    res_good = {f.code: f for f in run_repo_checks(good_snap)}
    assert res_good["LK-11"].passed is True and res_good["LK-11"].status == "pass"


def test_gh06_cve_and_typosquat_matching():
    from backend.engine.grader import compute_verdict
    from backend.engine.mod_repo import RepoSnapshot, run_repo_checks
    from backend.models import ModulesResult

    # Confirmed exact pin -> critical DOA
    vuln_snap = RepoSnapshot(
        owner="vibe",
        repo="vuln-next",
        all_paths=[("package.json", 200)],
        text_files={"package.json": '{"dependencies":{"next":"14.2.20","react":"^18.3.1"}}'},
    )
    res_vuln = {f.code: f for f in run_repo_checks(vuln_snap)}
    assert res_vuln["GH-06"].passed is False and res_vuln["GH-06"].severity == "critical"
    assert "CVE-2025-29927" in res_vuln["GH-06"].detail
    verdict = compute_verdict(ModulesResult(repo=[res_vuln["GH-06"]]), slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="repo")
    assert verdict.total_score <= 24

    # Unpatchable caret range (^8.5.1 has upper bound 9.0.0 == fixed_ver) -> confirmed critical
    unpatchable_caret = RepoSnapshot(
        owner="vibe",
        repo="vuln-jwt",
        all_paths=[("package.json", 200)],
        text_files={"package.json": '{"dependencies":{"jsonwebtoken":"^8.5.1"}}'},
    )
    res_jwt = {f.code: f for f in run_repo_checks(unpatchable_caret)}
    assert res_jwt["GH-06"].passed is False and res_jwt["GH-06"].severity == "critical"

    # Open caret (^14.2.20 can resolve to 14.2.28) without lockfile -> non-blocking hygiene info (no DOA cap!)
    caret_snap = RepoSnapshot(
        owner="vibe",
        repo="caret-next",
        all_paths=[("package.json", 200)],
        text_files={"package.json": '{"dependencies":{"next":"^14.2.20","react":"^18.3.1"}}'},
    )
    res_caret = {f.code: f for f in run_repo_checks(caret_snap)}
    assert res_caret["GH-06"].passed is False
    assert res_caret["GH-06"].axis == "hygiene" and res_caret["GH-06"].severity == "info"
    v_caret = compute_verdict(ModulesResult(repo=[res_caret["GH-06"]]), slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="repo")
    assert v_caret.grade == "SPARED" and v_caret.total_score >= 90

    # Open caret + package-lock.json pinned to patched 14.2.28 -> pass!
    locked_safe_snap = RepoSnapshot(
        owner="vibe",
        repo="locked-safe",
        all_paths=[("package.json", 200), ("package-lock.json", 400)],
        text_files={
            "package.json": '{"dependencies":{"next":"^14.2.20"}}',
            "package-lock.json": '{"packages":{"node_modules/next":{"version":"14.2.28"}}}',
        },
    )
    assert {f.code: f for f in run_repo_checks(locked_safe_snap)}["GH-06"].passed is True

    safe_snap = RepoSnapshot(
        owner="vibe",
        repo="safe-next",
        all_paths=[("package.json", 200)],
        text_files={"package.json": '{"dependencies":{"next":"14.2.28","react":"^18.3.1"}}'},
    )
    res_safe = {f.code: f for f in run_repo_checks(safe_snap)}
    assert res_safe["GH-06"].passed is True and res_safe["GH-06"].status == "pass"

    typo_snap = RepoSnapshot(
        owner="vibe",
        repo="typo-pkg",
        all_paths=[("package.json", 120), ("requirements.txt", 80)],
        text_files={
            "package.json": '{"dependencies":{"crossenv":"1.0.0"}}',
            "requirements.txt": "reqeusts==2.31.0\n",
        },
    )
    res_typo = {f.code: f for f in run_repo_checks(typo_snap)}
    assert res_typo["GH-06"].passed is False and res_typo["GH-06"].severity == "critical"
    assert "TYPOSQUAT" in res_typo["GH-06"].detail


def test_github_trees_etag_and_raw_fetch(monkeypatch):
    import asyncio
    from backend.engine import mod_repo

    mod_repo._META_ETAG_CACHE.clear()
    mod_repo._TREE_ETAG_CACHE.clear()
    calls: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        inm = request.headers.get("if-none-match", "")
        calls.append((url, inm))
        if url == "https://api.github.com/repos/kkiri/demo-tree":
            if inm == '"m1"':
                return httpx.Response(304, headers={"ETag": '"m1"'})
            return httpx.Response(200, headers={"ETag": '"m1"'}, json={"default_branch": "main", "homepage": "https://demo.dev"})
        if url == "https://api.github.com/repos/kkiri/demo-tree/git/trees/main?recursive=1":
            if inm == '"t1"':
                return httpx.Response(304, headers={"ETag": '"t1"'})
            return httpx.Response(
                200,
                headers={"ETag": '"t1"'},
                json={
                    "truncated": False,
                    "tree": [
                        {"path": "package.json", "type": "blob", "size": 45},
                        {"path": "src/App.tsx", "type": "blob", "size": 32},
                        {"path": "models/prod.cbm", "type": "blob", "size": 9_000_000},
                    ],
                },
            )
        if url == "https://raw.githubusercontent.com/kkiri/demo-tree/main/package.json":
            return httpx.Response(200, text='{"name":"demo-tree","dependencies":{}}')
        if url == "https://raw.githubusercontent.com/kkiri/demo-tree/main/src/App.tsx":
            return httpx.Response(200, text="export default function App(){return null;}")
        return httpx.Response(404)

    real_async_client = httpx.AsyncClient
    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(
        mod_repo.httpx,
        "AsyncClient",
        lambda **kw: real_async_client(transport=transport, headers=kw.get("headers")),
    )

    snap1 = asyncio.run(mod_repo.fetch_repo_snapshot("kkiri", "demo-tree"))
    assert ("models/prod.cbm", 9_000_000) in snap1.all_paths
    assert "models/prod.cbm" not in snap1.text_files
    assert "src/App.tsx" in snap1.text_files
    assert all("tarball" not in u for u, _ in calls)
    assert all("prod.cbm" not in u for u, _ in calls)

    # Second call sends If-None-Match and handles 304 without quota hit
    calls.clear()
    snap2 = asyncio.run(mod_repo.fetch_repo_snapshot("kkiri", "demo-tree"))
    assert "src/App.tsx" in snap2.text_files
    assert any(u.endswith("git/trees/main?recursive=1") and inm == '"t1"' for u, inm in calls)


def test_sl05_svg_complex_threshold_and_dropin_snippets():
    import asyncio
    from playwright.async_api import async_playwright
    from backend.engine import mod_slop
    from backend.models import CheckFinding, ModulesResult, Verdict
    from backend.reporter.hero_patch import build_fallback_hero_turn

    async def _run_svg():
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
            page = await browser.new_page(viewport={"width": 1280, "height": 800})
            try:
                await page.set_content("""
                    <svg width="64" height="64"><path d="M0 0"/><circle cx="10" cy="10" r="5"/><rect width="10" height="10"/></svg>
                    <p>단순 아이콘</p>
                """)
                s1, _ = await mod_slop.run_slop_checks(page)
                assert "커스텀 일러스트" not in next(f for f in s1 if f.code == "SL-05").detail

                await page.set_content("""
                    <svg width="120" height="120"><g><path d="M1 1"/><path d="M2 2"/><path d="M3 3"/><path d="M4 4"/><circle cx="5" cy="5" r="2"/><rect width="4" height="4"/><polygon points="0,0 5,5 10,0"/></g></svg>
                    <p>복합 아트워크</p>
                """)
                s2, _ = await mod_slop.run_slop_checks(page)
                assert "커스텀 일러스트" in next(f for f in s2 if f.code == "SL-05").detail
            finally:
                await browser.close()

    asyncio.run(_run_svg())

    mods = ModulesResult(
        leak=[
            CheckFinding(code="LK-06", passed=False, severity="warning", title="보안 헤더 누락", detail="X-Frame-Options 누락"),
            CheckFinding(code="LK-07", passed=False, severity="critical", title="RLS 누락", detail="RLS 누락"),
        ],
        repo=[
            CheckFinding(code="LK-11", passed=False, severity="critical", title="Server Action 인증", detail="무인증"),
        ],
    )
    from backend.engine.grader import compute_verdict
    verdict = compute_verdict(mods, slop_score=10, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="deep")
    turn = build_fallback_hero_turn("https://app.dev", verdict, mods, detected_stack=["Next.js", "Supabase"])
    assert "next.config.ts 보안 헤더" in turn.agent_fix_prompt
    assert "Supabase RLS 정책" in turn.agent_fix_prompt
    assert "Next.js 'use server' 액션 세션 가드" in turn.agent_fix_prompt
    assert "바로 코드 수정 금지" in turn.agent_fix_prompt
    assert "어떤 번호를 수정할까요" in turn.agent_fix_prompt


def test_gr01_demoted_to_hygiene_no_headline_hijack():
    import asyncio
    from fastapi import FastAPI
    from fastapi.responses import HTMLResponse
    from backend.engine import grader, mod_growth
    from backend.models import ModulesResult

    mini = FastAPI()

    @mini.get("/")
    def no_og():
        return HTMLResponse("<html><head><title>Hi</title></head><body>Ok</body></html>")

    port = _free_port()
    srv = uvicorn.Server(uvicorn.Config(mini, host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    base = f"http://127.0.0.1:{port}"
    try:
        with httpx.Client(trust_env=False) as c:
            for _ in range(30):
                try:
                    if c.get(f"{base}/", timeout=0.3).status_code == 200:
                        break
                except Exception:
                    time.sleep(0.05)
        gr01, _ = asyncio.run(mod_growth.check_gr01_raw_og(base, allow_internal_demo=True, demo_origin=base))
        assert gr01.passed is False
        assert gr01.axis == "hygiene"
        assert gr01.severity == "info"

        verdict = grader.compute_verdict(
            ModulesResult(bounce=[gr01]),
            slop_score=0,
            extra_api_calls=0,
            wasted_bandwidth_gb=0.0,
            seed="gr01-hygiene",
            scan_mode="quick",
        )
        assert verdict.grade == "SPARED"
        assert 90 <= verdict.total_score <= 95
        assert verdict.headline in grader.SPARED_HYGIENE
        assert verdict.headline not in grader.HEADLINE_POOL["GR-01"]
    finally:
        srv.should_exit = True
        t.join(timeout=2.0)




def test_owner_token_masking_and_before_after_og(monkeypatch, tmp_path):
    import asyncio
    import json
    import backend.main as main_mod
    from backend.engine import mod_repo
    from backend.guards.rate_cache import RateCacheStore

    store = RateCacheStore(db_path=str(tmp_path / "b1_owner.db"))
    monkeypatch.setattr(main_mod, "rate_cache", store)

    secret_val = "sk-proj-owneronly99999999999999999"
    bad_snap = mod_repo.RepoSnapshot(
        owner="owner",
        repo="b1demo",
        all_paths=[("package.json", 120), (".env", 60), ("src/app.ts", 140)],
        text_files={
            "package.json": json.dumps({"dependencies": {"react": "^19.0.0"}}),
            ".env": f"OPENAI_API_KEY={secret_val}\n",
            "src/app.ts": f'export const k = "{secret_val}";\n',
        },
    )
    good_snap = mod_repo.RepoSnapshot(
        owner="owner",
        repo="b1demo",
        all_paths=[("package.json", 120), (".gitignore", 30), ("src/app.ts", 100)],
        text_files={
            "package.json": json.dumps({"dependencies": {"react": "^19.0.0"}}),
            ".gitignore": ".env\n",
            "src/app.ts": "export const ok = 1;\n",
        },
    )
    state = {"snap": bad_snap}

    async def _fake_fetch(owner: str, repo: str):
        return state["snap"]

    monkeypatch.setattr(mod_repo, "fetch_repo_snapshot", _fake_fetch)

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://antihero.local") as client:
            r1 = await client.post("/api/scan", json={"url": "", "github_url": "https://github.com/owner/b1demo"})
            d1 = r1.json()
            assert r1.status_code == 200
            scan_id = d1["scan_id"]
            token = d1["owner_token"]
            assert token and len(token) >= 16
            assert d1["is_public_masked"] is False

            # Public view without owner_token -> masked prompt & evidence
            pub = (await client.get(f"/api/reports/{scan_id}")).json()
            assert pub["is_public_masked"] is True
            assert pub["owner_token"] is None
            assert secret_val not in json.dumps(pub, ensure_ascii=False)
            assert "공개 공유 링크에서는 보안상" in pub["hero_turn"]["agent_fix_prompt"]
            gh01_pub = next(f for f in pub["modules"]["repo"] if f["code"] == "GH-01")
            assert "마스킹" in gh01_pub["evidence_selector"]

            # Owner view with X-Owner-Token -> unmasked evidence & original fix prompt
            own = (await client.get(f"/api/reports/{scan_id}", headers={"X-Owner-Token": token})).json()
            assert own["is_public_masked"] is False
            assert own["owner_token"] is None
            assert "Anti-Hero 1단계" in own["hero_turn"]["agent_fix_prompt"]
            gh01_own = next(f for f in own["modules"]["repo"] if f["code"] == "GH-01")
            assert "마스킹" not in (gh01_own["evidence_selector"] or "")

            # Rescan with fixed repo -> fixed_critical_count >= 1 & compact Before->After OG PNG
            state["snap"] = good_snap
            r2 = await client.post(
                "/api/scan",
                json={"url": "", "github_url": "https://github.com/owner/b1demo", "force": True, "prev_scan_id": scan_id},
            )
            d2 = r2.json()
            assert d2["before_after"] is not None
            assert d2["before_after"]["score_delta"] > 0
            assert d2["before_after"]["fixed_critical_count"] >= 1

            og2 = await client.get(f"/api/og/{d2['scan_id']}.png")
            assert og2.status_code == 200
            assert og2.content[:4] == b"\x89PNG"
            assert len(og2.content) < 300_000

    asyncio.run(_run())


def test_bn02_popup_real_dismissal_and_unclosable_scoring():
    import asyncio
    from playwright.async_api import async_playwright
    from backend.engine import grader, mod_bounce
    from backend.models import ModulesResult

    async def _run():
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
            page = await browser.new_page(viewport={"width": 1280, "height": 720})
            try:
                # 1. Closable popup: caught as warning AND closed so underlying button is uncovered
                await page.set_content("""
                    <button id="bg-btn">Behind CTA</button>
                    <div id="promo-modal" style="position:fixed;inset:0;z-index:50;background:rgba(0,0,0,0.9);">
                        <button aria-label="Close" onclick="document.getElementById('promo-modal').style.display='none'">X</button>
                    </div>
                """)
                bn02_closable = await mod_bounce.check_bn02_popup(page, threshold=0.35, label="데스크톱")
                assert bn02_closable.passed is False and bn02_closable.severity == "warning"
                assert "닫기 동작 확인" in bn02_closable.detail
                still_vis = await page.evaluate("() => getComputedStyle(document.getElementById('promo-modal')).display")
                assert still_vis == "none"

                # 2. Unclosable >=50% popup: triggers critical DOA + <=39 score cap + unclosable headline
                await page.set_content("""
                    <div id="trap-modal" style="position:fixed;inset:0;z-index:99;background:#111;">
                        <button aria-label="Close">Broken X</button>
                    </div>
                """)
                bn02_trap = await mod_bounce.check_bn02_popup(page, threshold=0.35, label="데스크톱")
                assert bn02_trap.passed is False and bn02_trap.severity == "critical"
                assert "탈출 불가" in bn02_trap.detail
                v = grader.compute_verdict(
                    ModulesResult(bounce=[bn02_trap]),
                    slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="quick",
                )
                assert v.grade == "DOA" and v.total_score <= 39
                assert "닫기 버튼도 안 먹는" in v.headline
            finally:
                await browser.close()

    asyncio.run(_run())


def test_bn01_mobile_occlusion_hamburger_and_scoring():
    import asyncio
    from playwright.async_api import async_playwright
    from backend.engine import grader, mod_bounce
    from backend.models import ModulesResult

    async def _run():
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
            page = await browser.new_page(viewport={"width": 390, "height": 844})
            try:
                # 1. Fixed bar occluding CTA + dead mobile hamburger button -> BN-01 warning (-7)
                await page.set_content("""
                    <header style="height:56px;"><button aria-label="메뉴" style="width:40px;height:40px;">☰</button></header>
                    <button id="buy-cta" style="position:fixed;bottom:0;left:0;width:200px;height:48px;">주문하기</button>
                    <div id="bottom-bar" style="position:fixed;bottom:0;left:0;right:0;height:60px;background:#000;z-index:20;">배너</div>
                """)
                ctx_dummy = type("C", (), {"page_errors": []})()
                bn01_bad = await mod_bounce.check_bn01_mobile(page, ctx=ctx_dummy)
                assert bn01_bad.passed is False
                assert "가려 터치 불가" in bn01_bad.detail
                assert "무반응" in bn01_bad.detail
                v_bad = grader.compute_verdict(
                    ModulesResult(bounce=[bn01_bad]),
                    slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="quick",
                    target_platform="mobile",
                )
                assert "고정 바에 가려지거나 햄버거" in v_bad.headline

                # 2. Hamburger click throws uncaught pageerror -> BN-01 critical (DOA <=39)
                await page.set_content("""
                    <header style="height:56px;"><button id="hb" aria-label="menu" onclick="setTimeout(() => { throw new Error('MenuCrash'); }, 0)" style="width:40px;height:40px;">☰</button></header>
                """)
                errs = []
                page.on("pageerror", lambda e: errs.append(str(e)))
                ctx_err = type("C", (), {"page_errors": errs})()
                bn01_crash = await mod_bounce.check_bn01_mobile(page, ctx=ctx_err)
                assert bn01_crash.passed is False and bn01_crash.severity == "critical"
                v_crash = grader.compute_verdict(
                    ModulesResult(bounce=[bn01_crash]),
                    slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="quick",
                )
                assert v_crash.grade == "DOA" and v_crash.total_score <= 39

                # 3. Working hamburger drawer + clean mobile layout -> BN-01 pass
                await page.set_content("""
                    <header style="height:56px;">
                        <button id="hb2" aria-label="menu" aria-expanded="false" onclick="const d=document.getElementById('drw');const open=d.style.display==='block';d.style.display=open?'none':'block';this.setAttribute('aria-expanded',String(!open));" style="width:40px;height:40px;">☰</button>
                    </header>
                    <nav id="drw" style="display:none;"><a href="/about" style="display:inline-block;padding:12px;">About</a></nav>
                    <main><button style="min-width:120px;min-height:40px;">Action</button></main>
                """)
                bn01_ok = await mod_bounce.check_bn01_mobile(page, ctx=type("C", (), {"page_errors": []})())
                assert bn01_ok.passed is True
            finally:
                await browser.close()

    asyncio.run(_run())


def test_deep_explorer_cta_entry_tabs_and_gremlins_monkey():
    import asyncio
    from fastapi import FastAPI
    from fastapi.responses import HTMLResponse
    from playwright.async_api import async_playwright
    from backend.engine import mod_monkey
    from backend.engine.browser_runner import ScanPolicy, _run_scan_inner

    app_ex = FastAPI()

    @app_ex.get("/")
    def landing():
        return HTMLResponse("""<!doctype html><html><head><title>Studio</title></head><body>
            <div role="tablist">
                <button role="tab" aria-selected="true" onclick="document.getElementById('tabout').textContent='T1'">Tab1</button>
                <button role="tab" aria-selected="false" onclick="document.getElementById('tabout').textContent='T2';this.setAttribute('aria-selected','true')">Tab2</button>
            </div>
            <div id="tabout">T1</div>
            <a href="/app" style="display:inline-block;padding:12px 24px;">시작하기</a>
        </body></html>""")

    @app_ex.get("/app")
    def inner_app():
        return HTMLResponse("""<!doctype html><html><head><title>App Workspace</title></head><body>
            <main>
                <input id="q" type="text" placeholder="query" />
                <button id="boom-btn" style="width:180px;height:48px;" onclick="setTimeout(() => { throw new Error('MonkeyBoom'); }, 0)">실행하기</button>
            </main>
        </body></html>""")

    port = _free_port()
    srv = uvicorn.Server(uvicorn.Config(app_ex, host="127.0.0.1", port=port, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    base = f"http://127.0.0.1:{port}"
    try:
        with httpx.Client(trust_env=False) as c:
            for _ in range(30):
                try:
                    if c.get(f"{base}/", timeout=0.3).status_code == 200:
                        break
                except Exception:
                    time.sleep(0.05)

        policy = ScanPolicy(allow_private_ip=True, max_duration_sec=20.0)
        stages: list[tuple[str, int]] = []
        modules, verdict, _, _, _, fp = asyncio.run(
            _run_scan_inner(
                f"{base}/",
                allow_internal_demo=True,
                demo_origin=base,
                policy=policy,
                on_stage=lambda s, p: stages.append((s, p)),
            )
        )
        cr05 = next(f for f in modules.crash if f.code == "CR-05")
        cr02 = next(f for f in modules.crash if f.code == "CR-02")
        assert len(stages) >= 4
        assert fp["_meta"]["has_backend"] is True
        # Explorer enters /app via '시작하기' and gremlins.js or CR-01/CR-02/CR-05 catches MonkeyBoom crash
        assert (not cr05.passed and "시작하기" in cr05.detail) or (not cr02.passed and "MonkeyBoom" in cr02.detail)
        assert verdict.grade == "DOA" and verdict.total_score <= 39

        # Direct deterministic seeded gremlins.js test
        async def _direct_monkey():
            async with async_playwright() as p:
                browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
                page = await browser.new_page()
                errs: list[str] = []
                page.on("pageerror", lambda e: errs.append(str(e)))
                try:
                    await page.goto(f"{base}/app", wait_until="domcontentloaded")
                    res = await mod_monkey.run_seeded_monkey_burst(
                        page, type("C", (), {"page_errors": errs})(), seed_str="seed-1", duration_cap_sec=1.6, max_actions=20
                    )
                    assert res["ran"] is True
                    assert any("MonkeyBoom" in e for e in res["new_page_errors"])
                finally:
                    await browser.close()

        asyncio.run(_direct_monkey())
    finally:
        srv.should_exit = True
        t.join(timeout=2.0)


def test_gemini_copy_429_fallback_cooldown_and_cache(monkeypatch):
    import asyncio
    from backend.engine.grader import compute_verdict
    from backend.models import CheckFinding, ModulesResult
    from backend.reporter import hero_patch

    mods = ModulesResult(
        crash=[
            CheckFinding(code="CR-01", passed=True, severity="critical", title="광클 중복 발사", detail="ok"),
        ],
        leak=[
            CheckFinding(
                code="LK-06",
                passed=False,
                severity="warning",
                title="보안 헤더·CORS·쿠키 플래그",
                detail="보안 헤더 누락 확인됨.",
                metric="보안 헤더 2종 누락",
                evidence_selector="HTTP Response Headers",
            )
        ],
        bounce=[],
        slop=[],
    )
    verdict = compute_verdict(
        mods,
        slop_score=24,
        extra_api_calls=0,
        wasted_bandwidth_gb=0.0,
        seed="https://app.test",
        scan_mode="quick",
    )

    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setenv("GEMINI_API_KEY", "dummy-key")
    hero_patch._COPY_CACHE.clear()
    hero_patch._GEMINI_COOLDOWN_UNTIL = 0.0
    hero_patch._OPENAI_COOLDOWN_UNTIL = 0.0

    err_calls = 0

    def raise_429(_fact_json: str):
        nonlocal err_calls
        err_calls += 1
        raise RuntimeError("429 RESOURCE_EXHAUSTED: quota exceeded")

    monkeypatch.setattr(hero_patch, "_call_gemini_sync", raise_429)

    t1 = asyncio.run(hero_patch.generate_hero_turn("https://app.test", verdict, mods, detected_stack=["Next.js"]))
    t2 = asyncio.run(hero_patch.generate_hero_turn("https://app.test", verdict, mods, detected_stack=["Next.js"]))
    assert err_calls == 1
    assert t1.headline is None and t2.headline is None
    assert "클릭재킹" in t1.briefing_lines[1]
    assert "보안 헤더 2종 누락" in t1.agent_fix_prompt
    assert "광클 중복 발사" in t1.agent_fix_prompt
    assert "영역별 점수" in t1.agent_fix_prompt
    assert "next.config.ts 보안 헤더" in t1.agent_fix_prompt

    hero_patch._COPY_CACHE.clear()
    hero_patch._GEMINI_COOLDOWN_UNTIL = 0.0
    ok_calls = 0

    def succeed_copy(_fact_json: str):
        nonlocal ok_calls
        ok_calls += 1
        return {
            "headline": "헤더 2종 빠져서 클릭재킹에 뚫렸어.",
            "briefing_lines": ["a", "b", "c"],
        }

    monkeypatch.setattr(hero_patch, "_call_gemini_sync", succeed_copy)

    hit1 = asyncio.run(hero_patch.generate_hero_turn("https://app.test", verdict, mods, detected_stack=["Next.js"]))
    hit2 = asyncio.run(hero_patch.generate_hero_turn("https://app.test", verdict, mods, detected_stack=["Next.js"]))
    assert ok_calls == 1
    assert hit1.headline == "헤더 2종 빠져서 클릭재킹에 뚫렸어."
    assert hit2.headline == "헤더 2종 빠져서 클릭재킹에 뚫렸어."
    assert hit1.briefing_lines == ["a", "b", "c"]
    assert hit2.briefing_lines == ["a", "b", "c"]
    assert "보안 헤더 2종 누락" in hit1.agent_fix_prompt
    assert "next.config.ts 보안 헤더" in hit1.agent_fix_prompt


def test_openai_primary_then_gemini_then_local_fallback(monkeypatch):
    import asyncio
    from backend.engine.grader import compute_verdict
    from backend.models import CheckFinding, ModulesResult
    from backend.reporter import hero_patch

    mods = ModulesResult(
        crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="광클 중복 발사", detail="ok")],
        leak=[
            CheckFinding(
                code="LK-06",
                passed=False,
                severity="warning",
                title="보안 헤더·CORS·쿠키 플래그",
                detail="보안 헤더 누락 확인됨.",
                metric="보안 헤더 2종 누락",
            )
        ],
    )
    verdict = compute_verdict(mods, slop_score=20, extra_api_calls=0, wasted_bandwidth_gb=0.0, seed="https://chain.test")

    monkeypatch.setenv("OPENAI_API_KEY", "sk-dummy")
    monkeypatch.setenv("GEMINI_API_KEY", "gm-dummy")

    # 1. Both keys set, OpenAI succeeds -> Gemini not called
    hero_patch._COPY_CACHE.clear()
    hero_patch._OPENAI_COOLDOWN_UNTIL = 0.0
    hero_patch._GEMINI_COOLDOWN_UNTIL = 0.0
    oa_calls = 0
    gm_calls = 0

    def oa_ok(_fact_json: str):
        nonlocal oa_calls
        oa_calls += 1
        return {"headline": "오픈AI가 쓴 직설 헤드라인.", "briefing_lines": ["o1", "o2", "o3"]}

    def gm_ok(_fact_json: str):
        nonlocal gm_calls
        gm_calls += 1
        return {"headline": "제미나이 백업 헤드라인.", "briefing_lines": ["g1", "g2", "g3"]}

    monkeypatch.setattr(hero_patch, "_call_openai_sync", oa_ok)
    monkeypatch.setattr(hero_patch, "_call_gemini_sync", gm_ok)

    t_oa = asyncio.run(hero_patch.generate_hero_turn("https://chain.test", verdict, mods, detected_stack=["Next.js"]))
    assert oa_calls == 1 and gm_calls == 0
    assert t_oa.headline == "오픈AI가 쓴 직설 헤드라인."
    assert t_oa.briefing_lines == ["o1", "o2", "o3"]
    assert "보안 헤더 2종 누락" in t_oa.agent_fix_prompt

    # 2. OpenAI 429 -> sets OpenAI cooldown & immediately falls back to Gemini; second call skips OpenAI
    hero_patch._COPY_CACHE.clear()
    hero_patch._OPENAI_COOLDOWN_UNTIL = 0.0
    hero_patch._GEMINI_COOLDOWN_UNTIL = 0.0
    oa_calls = 0
    gm_calls = 0

    def oa_429(_fact_json: str):
        nonlocal oa_calls
        oa_calls += 1
        raise RuntimeError("OpenAI 429 rate limit")

    monkeypatch.setattr(hero_patch, "_call_openai_sync", oa_429)

    t_fb1 = asyncio.run(hero_patch.generate_hero_turn("https://chain.test", verdict, mods, detected_stack=["Next.js"]))
    assert oa_calls == 1 and gm_calls == 1
    assert t_fb1.headline == "제미나이 백업 헤드라인."
    assert t_fb1.briefing_lines == ["g1", "g2", "g3"]

    hero_patch._COPY_CACHE.clear()
    t_fb2 = asyncio.run(hero_patch.generate_hero_turn("https://chain.test", verdict, mods, detected_stack=["Next.js"]))
    assert oa_calls == 1 and gm_calls == 2
    assert t_fb2.headline == "제미나이 백업 헤드라인."

    # 3. Both OpenAI and Gemini fail -> deterministic local fallback without raising
    hero_patch._COPY_CACHE.clear()
    hero_patch._OPENAI_COOLDOWN_UNTIL = 0.0
    hero_patch._GEMINI_COOLDOWN_UNTIL = 0.0

    def gm_err(_fact_json: str):
        raise RuntimeError("500 backend down")

    monkeypatch.setattr(hero_patch, "_call_gemini_sync", gm_err)
    t_local = asyncio.run(hero_patch.generate_hero_turn("https://chain.test", verdict, mods, detected_stack=["Next.js"]))
    assert t_local.headline is None
    assert "클릭재킹" in t_local.briefing_lines[1]
    assert "보안 헤더 2종 누락" in t_local.agent_fix_prompt


def test_self_scan_easter_egg_guard(monkeypatch):
    from backend.guards.domain_guard import LOCAL_MSG, SELF_SCAN_MSG, check_url_sync

    d1 = check_url_sync("https://anti-hero.kr")
    assert d1.allowed is False
    assert d1.reason == "self_scan"
    assert d1.easter_egg_message == SELF_SCAN_MSG

    d2 = check_url_sync("https://www.antihero.kr/r/abc123")
    assert d2.allowed is False
    assert d2.reason == "self_scan"
    assert d2.easter_egg_message == SELF_SCAN_MSG

    monkeypatch.setenv("ANTIHERO_SELF_DOMAINS", "my-antihero.vercel.app")
    d3 = check_url_sync("https://my-antihero.vercel.app")
    assert d3.allowed is False and d3.reason == "self_scan"

    d_local = check_url_sync("http://localhost:8000")
    assert d_local.allowed is False
    assert d_local.reason == "ssrf_local"
    assert d_local.easter_egg_message == LOCAL_MSG


def test_target_platform_pc_and_mobile_scoring():
    from backend.engine.grader import compute_verdict
    from backend.models import CheckFinding, ModulesResult

    def make_mods(detail: str, metric: str) -> ModulesResult:
        return ModulesResult(
            crash=[CheckFinding(code="CR-01", passed=True, severity="critical", title="광클", detail="ok")],
            leak=[CheckFinding(code="LK-03", passed=True, severity="critical", title="키", detail="ok")],
            bounce=[
                CheckFinding(
                    code="BN-01",
                    passed=False,
                    severity="warning",
                    title="모바일(390px) 넘침·잘림",
                    detail=detail,
                    metric=metric,
                )
            ],
            slop=[],
        )

    # 1. PC (desktop, default): weights 35/35/20 (quick) & 30/30/15/15 (deep); non-critical BN-01 demoted to hygiene
    m_desk = make_mods("390px 모바일 가로 넘침(+60px)", "가로 넘침(+60px)")
    v_desk_q = compute_verdict(m_desk, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="quick", target_platform="desktop")
    assert v_desk_q.grade == "SPARED" and v_desk_q.total_score >= 90
    assert m_desk.bounce[0].axis == "hygiene" and m_desk.bounce[0].severity == "info"
    assert [p.max_score for p in v_desk_q.pillar_scores] == [35, 35, 20, 10]

    m_desk_d = make_mods("390px 모바일 가로 넘침(+60px)", "가로 넘침(+60px)")
    v_desk_d = compute_verdict(m_desk_d, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="deep", target_platform="desktop")
    assert [p.max_score for p in v_desk_d.pillar_scores] == [30, 30, 15, 15, 10]

    # Legacy "hybrid" gracefully maps to desktop defaults
    m_legacy = make_mods("390px 모바일 가로 넘침(+60px)", "가로 넘침(+60px)")
    v_legacy = compute_verdict(m_legacy, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="quick", target_platform="hybrid")
    assert v_legacy.grade == "SPARED" and v_legacy.total_score >= 90
    assert m_legacy.bounce[0].axis == "hygiene"
    assert [p.max_score for p in v_legacy.pillar_scores] == [35, 35, 20, 10]

    # 2. Mobile: weights 30/25/35 (quick) & 25/25/30/10 (deep); strict BN-01..03 release scoring with 1.5x deduction
    m_mob = make_mods("390px 모바일 가로 넘침(+60px)", "가로 넘침(+60px)")
    v_mob_q = compute_verdict(m_mob, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="quick", target_platform="mobile")
    assert v_mob_q.grade == "BLEEDING" and v_mob_q.total_score <= 89
    assert [p.max_score for p in v_mob_q.pillar_scores] == [30, 25, 35, 10]

    m_mob2 = make_mods("390px 모바일 가로 넘침(+60px)", "가로 넘침(+60px)")
    m_mob2.bounce.append(CheckFinding(code="BN-03", passed=False, severity="warning", title="저속망", detail="심각 FCP 지연"))
    m_desk2 = make_mods("390px 모바일 가로 넘침(+60px)", "가로 넘침(+60px)")
    m_desk2.bounce.append(CheckFinding(code="BN-03", passed=False, severity="warning", title="저속망", detail="심각 FCP 지연"))
    v_mob2 = compute_verdict(m_mob2, slop_score=30, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="quick", target_platform="mobile")
    v_desk2 = compute_verdict(m_desk2, slop_score=30, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="quick", target_platform="desktop")
    assert v_mob2.total_score < v_desk2.total_score

    m_mob_d = make_mods("390px 모바일 가로 넘침(+60px)", "가로 넘침(+60px)")
    v_mob_d = compute_verdict(m_mob_d, slop_score=0, extra_api_calls=0, wasted_bandwidth_gb=0.0, scan_mode="deep", target_platform="mobile")
    assert [p.max_score for p in v_mob_d.pillar_scores] == [25, 25, 30, 10, 10]


def test_auth_and_showcase_board_flow(monkeypatch, tmp_path):
    import asyncio
    import backend.main as main_mod
    from backend.guards.rate_cache import RateCacheStore
    from backend.showcase_store import ShowcaseAuthStore

    db_file = tmp_path / "showcase_test.db"
    temp_rate = RateCacheStore(db_path=db_file)
    temp_showcase = ShowcaseAuthStore(db_path=db_file)
    monkeypatch.setattr(main_mod, "rate_cache", temp_rate)
    monkeypatch.setattr(main_mod, "showcase_store", temp_showcase)

    # Seed one failing (<70 / DOA) report and two passing (>=70) reports
    temp_rate.save_report(
        "low70",
        {
            "scan_id": "low70",
            "target_url": "https://low-app.example.com",
            "verdict": {"grade": "DOA", "total_score": 38, "benchmark_tier": "긴급 대피"},
            "detected_stack": ["Vite"],
        },
        owner_token="tok_low",
    )
    temp_rate.save_report(
        "pass82",
        {
            "scan_id": "pass82",
            "target_url": "https://my-web.example.com",
            "github_url": "https://github.com/kkiri722/my-web",
            "verdict": {"grade": "BLEEDING", "total_score": 82, "benchmark_tier": "오픈 베타급 B+"},
            "detected_stack": ["Next.js", "Supabase"],
        },
        owner_token="tok_pass82",
    )
    temp_rate.save_report(
        "pass94",
        {
            "scan_id": "pass94",
            "target_url": "https://my-web.example.com/",
            "verdict": {"grade": "SPARED", "total_score": 94, "benchmark_tier": "상용 출시 가능 A+"},
            "detected_stack": ["Next.js", "Supabase", "Tailwind CSS"],
        },
        owner_token="tok_pass94",
    )

    async def _run():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://antihero.local") as c1:
            # 1. Register user 1 -> cookie auto-set -> /api/auth/me
            reg = await c1.post(
                "/api/auth/register",
                json={"email": "Alpha@Example.com", "password": "password123", "nickname": "알파빌더"},
            )
            assert reg.status_code == 200
            assert reg.json()["user"]["email"] == "alpha@example.com"
            assert reg.json()["user"]["nickname"] == "알파빌더"

            me1 = await c1.get("/api/auth/me")
            assert me1.json()["user"]["nickname"] == "알파빌더"

            # Logout & login again
            await c1.post("/api/auth/logout")
            assert (await c1.get("/api/auth/me")).json()["user"] is None

            login_bad = await c1.post(
                "/api/auth/login",
                json={"email": "alpha@example.com", "password": "wrongpass"},
            )
            assert login_bad.status_code == 401

            login_ok = await c1.post(
                "/api/auth/login",
                json={"email": "alpha@example.com", "password": "password123"},
            )
            assert login_ok.status_code == 200

            # 2. Reject <70 / DOA report (400)
            bad_low = await c1.post(
                "/api/showcase",
                json={
                    "scan_id": "low70",
                    "owner_token": "tok_low",
                    "category": "app",
                    "name": "실패앱",
                    "pitch": "테스트용 실패 앱 강점 소개입니다.",
                },
            )
            assert bad_low.status_code == 400

            # 3. Reject invalid owner_token on >=70 report (403)
            bad_tok = await c1.post(
                "/api/showcase",
                json={
                    "scan_id": "pass82",
                    "owner_token": "wrong_token",
                    "category": "web",
                    "name": "남의웹",
                    "pitch": "남의 스캔 결과를 가로채는 시도입니다.",
                },
            )
            assert bad_tok.status_code == 403

            # 4. Publish >=70 report into 'web' category
            pub1 = await c1.post(
                "/api/showcase",
                json={
                    "scan_id": "pass82",
                    "owner_token": "tok_pass82",
                    "category": "web",
                    "name": "마이웹 서비스",
                    "pitch": "3초 만에 견적을 뽑아주는 바이브코딩 SaaS입니다.",
                },
            )
            assert pub1.status_code == 200
            item = pub1.json()["item"]
            item_id = item["id"]
            assert item["category"] == "web"
            assert item["total_score"] == 82
            assert item["is_mine"] is True

            assert len((await c1.get("/api/showcase?category=web")).json()["items"]) == 1
            assert len((await c1.get("/api/showcase?category=app")).json()["items"]) == 0

            # 5. Same user re-submitting canonical URL updates existing row cleanly (82 -> 94)
            pub2 = await c1.post(
                "/api/showcase",
                json={
                    "scan_id": "pass94",
                    "owner_token": "tok_pass94",
                    "category": "web",
                    "name": "마이웹 Pro",
                    "pitch": "보안 패치 완료 후 94점 달성한 서비스입니다.",
                },
            )
            assert pub2.status_code == 200
            assert pub2.json()["item"]["id"] == item_id
            assert pub2.json()["item"]["total_score"] == 94

            # 6. Second user blocked from hijacking same canonical URL (409), can toggle upvote
            async with httpx.AsyncClient(transport=transport, base_url="http://antihero.local") as c2:
                reg2 = await c2.post(
                    "/api/auth/register",
                    json={"email": "beta@example.com", "password": "password123", "nickname": "베타유저"},
                )
                assert reg2.status_code == 200

                hijack = await c2.post(
                    "/api/showcase",
                    json={
                        "scan_id": "pass94",
                        "owner_token": "tok_pass94",
                        "category": "app",
                        "name": "가로채기",
                        "pitch": "다른 계정이 같은 URL을 등록 시도합니다.",
                    },
                )
                assert hijack.status_code == 409

                up1 = await c2.post(f"/api/showcase/{item_id}/upvote")
                assert up1.status_code == 200 and up1.json() == {"item_id": item_id, "upvotes": 1, "upvoted": True}
                up2 = await c2.post(f"/api/showcase/{item_id}/upvote")
                assert up2.status_code == 200 and up2.json() == {"item_id": item_id, "upvotes": 0, "upvoted": False}

                # Forbidden edit/delete by non-owner
                assert (
                    await c2.patch(
                        f"/api/showcase/{item_id}",
                        json={"category": "app", "name": "해킹", "pitch": "권한 없는 수정 시도입니다."},
                    )
                ).status_code == 403
                assert (await c2.delete(f"/api/showcase/{item_id}")).status_code == 403

            # 7. Author PATCH & DELETE
            upd = await c1.patch(
                f"/api/showcase/{item_id}",
                json={"category": "app", "name": "마이앱", "pitch": "웹에서 앱 분야로 변경해 홍보합니다."},
            )
            assert upd.status_code == 200
            assert upd.json()["item"]["category"] == "app"
            assert upd.json()["item"]["name"] == "마이앱"

            dele = await c1.delete(f"/api/showcase/{item_id}")
            assert dele.status_code == 200
            assert (await c1.get("/api/showcase")).json()["items"] == []

    asyncio.run(_run())


def test_monkey_benign_error_filter_and_minimal_slop_fairness():
    import asyncio
    from playwright.async_api import async_playwright
    from backend.engine import mod_monkey, mod_slop

    assert mod_monkey.is_benign_monkey_error("ResizeObserver loop limit exceeded") is True
    assert mod_monkey.is_benign_monkey_error("Script error.") is True
    assert mod_monkey.is_benign_monkey_error("TypeError at https://www.googletagmanager.com/gtag/js") is True
    assert mod_monkey.is_benign_monkey_error("TypeError: MonkeyBoom is not a function") is False

    async def _run_slop():
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
            page = await browser.new_page(viewport={"width": 1280, "height": 800})
            try:
                await page.set_content("""
                    <!doctype html>
                    <html lang="ko">
                    <head>
                      <link rel="icon" href="/favicon.ico" />
                      <style>
                        body { font-family: 'Pretendard', sans-serif; font-size: 16px; margin: 0; }
                        h1 { font-size: 36px; word-break: keep-all; }
                        p { word-break: keep-all; }
                      </style>
                    </head>
                    <body>
                      <main>
                        <h1>군더더기 없는 깔끔한 실무형 대시보드입니다</h1>
                        <p>장식용 배지나 보라색 그라데이션 없이 핵심 기능만 제공합니다.</p>
                      </main>
                    </body>
                    </html>
                """)
                findings, slop_score = await mod_slop.run_slop_checks(page)
                dscore = mod_slop.extract_design_score(findings, slop_score)
                assert dscore >= 7
                sl05 = next(f for f in findings if f.code == "SL-05")
                assert "절제된 미니멀 마감" in sl05.detail
            finally:
                await browser.close()

    asyncio.run(_run_slop())














