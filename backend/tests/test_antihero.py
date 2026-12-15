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
