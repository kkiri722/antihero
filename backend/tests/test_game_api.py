import asyncio

import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.models import AxisBreakdown, RepoSoulProfile
from backend.soul_parser import classify_axes, parse_github_url, summon_repo_soul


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
    profile = asyncio.run(summon_repo_soul(""))
    assert profile.mode == "solo"
    client = TestClient(app)
    resp = client.post("/api/soul/summon", json={"github_url": ""})
    assert resp.status_code == 200
    assert resp.json()["mode"] == "solo"
