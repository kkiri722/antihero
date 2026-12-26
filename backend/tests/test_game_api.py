import asyncio

import pytest
from fastapi.testclient import TestClient

from backend import soul_parser
from backend.main import app, reset_rate_limiter
from backend.models import AxisBreakdown, RepoSoulProfile
from backend.soul_parser import classify_axes, clear_soul_cache, parse_github_url, summon_repo_soul


def test_health_get_and_head():
    client = TestClient(app)
    assert client.get("/health").status_code == 200
    assert client.head("/health").status_code == 200


def test_repo_soul_profile_model():
    profile = RepoSoulProfile(
        owner="kkiri722",
        repo="antihero",
        axes=AxisBreakdown(frontend=50, backend=30, data=10, system=10),
        main_axis="frontend",
        sub_axis="backend",
    )
    assert profile.axes.frontend + profile.axes.backend + profile.axes.data + profile.axes.system == 100
    assert profile.mode == "soul"


def test_parse_github_url_variants():
    assert parse_github_url("https://github.com/kkiri722/antihero") == ("kkiri722", "antihero")
    assert parse_github_url("github.com/kkiri722/antihero.git") == ("kkiri722", "antihero")
    assert parse_github_url("kkiri722/antihero") == ("kkiri722", "antihero")
    with pytest.raises(ValueError):
        parse_github_url("https://example.com/not-github/repo")


def test_classify_axes_fullstack_and_blank():
    axes, is_blank, key_files = classify_axes(
        languages={"TypeScript": 60000, "Python": 25000, "SQL": 10000, "Dockerfile": 5000},
        tree_paths=[
            "frontend/src/App.tsx",
            "frontend/src/components/Card.tsx",
            "backend/api/main.py",
            "supabase/migrations/001_init.sql",
            "Dockerfile",
            ".github/workflows/deploy.yml",
        ],
    )
    assert not is_blank
    assert axes.frontend + axes.backend + axes.data + axes.system == 100
    assert axes.frontend > axes.data
    assert axes.system > 0
    assert "App.tsx" in key_files

    blank_axes, blank_flag, _ = classify_axes({}, ["README.md", "docs/spec.md"])
    assert blank_flag is True
    assert blank_axes == AxisBreakdown(frontend=25, backend=25, data=25, system=25)


def test_summon_solo_endpoint():
    reset_rate_limiter()
    profile = asyncio.run(summon_repo_soul(""))
    assert profile.mode == "solo"
    client = TestClient(app)
    resp = client.post("/api/soul/summon", json={"github_url": ""})
    assert resp.status_code == 200
    assert resp.json()["mode"] == "solo"


def test_sqlite_cache_hit_and_rate_limiter(tmp_path, monkeypatch):
    reset_rate_limiter()
    clear_soul_cache()
    monkeypatch.setattr(soul_parser, "_CACHE_DB_PATH", tmp_path / "cache.db")

    sample = RepoSoulProfile(
        owner="kkiri722",
        repo="cached-demo",
        axes=AxisBreakdown(frontend=40, backend=30, data=20, system=10),
        main_axis="frontend",
        sub_axis="backend",
    )
    soul_parser._write_disk_cache("kkiri722/cached-demo", sample)

    # Clear L1 so summon_repo_soul must read from SQLite L2 without calling GitHub
    clear_soul_cache()
    hit = asyncio.run(summon_repo_soul("kkiri722/cached-demo"))
    assert hit.owner == "kkiri722"
    assert hit.repo == "cached-demo"

    client = TestClient(app)
    for _ in range(10):
        r = client.post(
            "/api/soul/summon",
            json={"github_url": "kkiri722/cached-demo"},
            headers={"X-Forwarded-For": "203.0.113.9"},
        )
        assert r.status_code == 200

    limited = client.post(
        "/api/soul/summon",
        json={"github_url": "kkiri722/cached-demo"},
        headers={"X-Forwarded-For": "203.0.113.9"},
    )
    assert limited.status_code == 429

    # Empty solo URLs bypass the IP limiter
    solo = client.post(
        "/api/soul/summon",
        json={"github_url": ""},
        headers={"X-Forwarded-For": "203.0.113.9"},
    )
    assert solo.status_code == 200
    reset_rate_limiter()


def test_security_headers_and_input_limits():
    client = TestClient(app)

    r = client.get("/health")
    assert r.status_code == 200
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "content-security-policy" in r.headers
    assert "permissions-policy" in r.headers
    assert "strict-transport-security" not in r.headers

    r_https = client.get("/health", headers={"X-Forwarded-Proto": "https"})
    assert "max-age=31536000" in r_https.headers["strict-transport-security"]

    solo = client.post("/api/soul/summon", json={"github_url": ""})
    assert solo.status_code == 200
    assert solo.headers["cache-control"] == "no-store"

    too_long = client.post("/api/soul/summon", json={"github_url": "https://github.com/a/" + "x" * 300})
    assert too_long.status_code == 422

    too_big = client.post(
        "/api/soul/summon",
        content=b" " * (17 * 1024),
        headers={"Content-Type": "application/json"},
    )
    assert too_big.status_code == 413
    assert r.headers["x-permitted-cross-domain-policies"] == "none"


def test_github_url_traversal_and_length_guards():
    for bad in ("../secret", "owner/..", "a" * 40 + "/repo", "owner/" + "b" * 101):
        with pytest.raises(ValueError):
            parse_github_url(bad)


def test_playtest_auth_rate_limit(monkeypatch):
    reset_rate_limiter()
    monkeypatch.setenv("PLAYTEST_CODE", "top-secret-code")
    client = TestClient(app)

    headers = {"Authorization": "Basic dXNlcjp3cm9uZw==", "X-Forwarded-For": "198.51.100.42"}
    for _ in range(20):
        resp = client.get("/api/soul/summon", headers=headers)
        assert resp.status_code == 401

    blocked = client.get("/api/soul/summon", headers=headers)
    assert blocked.status_code == 429
    reset_rate_limiter()
