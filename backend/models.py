from typing import Literal, Optional
from pydantic import BaseModel, Field


class ScanRequest(BaseModel):
    url: str = ""
    is_demo: bool = False


class CheckFinding(BaseModel):
    code: str
    passed: bool
    severity: Literal["critical", "warning", "info"]
    title: str
    detail: str
    metric: Optional[str] = None
    evidence_selector: Optional[str] = None
    screenshot_b64: Optional[str] = None


class WasteEstimate(BaseModel):
    extra_api_calls: int = 0
    wasted_bandwidth_gb: float = 0.0


class KeyStat(BaseModel):
    label: str
    value: str
    tone: Literal["danger", "warn", "muted"] = "muted"


class Verdict(BaseModel):
    grade: Literal["DOA", "BLEEDING", "SPARED"]
    headline: str
    slop_score: int = Field(ge=0, le=100)
    survival_score: int = Field(default=100, ge=0, le=100)
    top_percent: int = Field(default=1, ge=1, le=99)
    site_profile: Optional[str] = None
    estimated_waste_per_1k_visitors: WasteEstimate
    key_stats: list[KeyStat] = Field(default_factory=list)


class ModulesResult(BaseModel):
    crash: list[CheckFinding] = Field(default_factory=list)
    leak: list[CheckFinding] = Field(default_factory=list)
    bounce: list[CheckFinding] = Field(default_factory=list)
    slop: list[CheckFinding] = Field(default_factory=list)


class HeroTurn(BaseModel):
    briefing_lines: list[str]
    agent_fix_prompt: str


class ScanResponse(BaseModel):
    status: Literal["completed", "blocked_easter_egg", "rate_limited", "error"]
    easter_egg_message: Optional[str] = None
    target_url: str
    scanned_at: str
    cached: bool = False
    duration_sec: float = 0.0
    intercepted_writes_count: int = 0
    detected_stack: list[str] = Field(default_factory=list)
    verdict: Optional[Verdict] = None
    modules: Optional[ModulesResult] = None
    hero_turn: Optional[HeroTurn] = None
