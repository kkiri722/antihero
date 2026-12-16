from typing import Literal, Optional
from pydantic import BaseModel, Field


class ScanRequest(BaseModel):
    url: str = ""
    is_demo: bool = False
    github_url: Optional[str] = None
    force: bool = False
    prev_scan_id: Optional[str] = None
    target_platform: Literal["desktop", "mobile", "hybrid"] = "desktop"


class BeforeAfterDelta(BaseModel):
    prev_grade: Literal["DOA", "BLEEDING", "SPARED"]
    prev_score: int = 0
    prev_tier: str = ""
    grade_improved: bool = False
    score_delta: int = 0
    fixed_critical_count: int = 0


class CheckFinding(BaseModel):
    code: str
    passed: bool
    status: Optional[Literal["pass", "fail", "na", "skipped"]] = None
    axis: Literal["release", "hygiene", "slop"] = "release"
    severity: Literal["critical", "warning", "info"]
    title: str
    detail: str
    metric: Optional[str] = None
    evidence_selector: Optional[str] = None
    screenshot_b64: Optional[str] = None

    def model_post_init(self, __context) -> None:
        if self.status is None:
            self.status = "pass" if self.passed else "fail"


class WasteEstimate(BaseModel):
    extra_api_calls: int = 0
    wasted_bandwidth_gb: float = 0.0


class KeyStat(BaseModel):
    label: str
    value: str
    tone: Literal["danger", "warn", "muted"] = "muted"


class PillarScore(BaseModel):
    key: Literal["crash", "leak", "bounce", "repo", "design"]
    label: str
    score: int = Field(ge=0, le=100)
    max_score: int = Field(default=25, ge=1, le=100)
    tone: Literal["ok", "info", "warn", "danger"] = "ok"


class Verdict(BaseModel):
    grade: Literal["DOA", "BLEEDING", "SPARED"]
    headline: str
    slop_score: int = Field(ge=0, le=100)
    design_score: int = Field(default=6, ge=0, le=10)
    survival_score: int = Field(default=100, ge=0, le=100)
    top_percent: int = Field(default=1, ge=1, le=99)
    total_score: int = Field(default=100, ge=0, le=100)
    site_profile: Optional[str] = None
    benchmark_tier: str = ""
    benchmark_comment: str = ""
    applicable_count: int = 0
    total_core_count: int = 0
    skipped_count: int = 0
    auth_wall_detected: bool = False
    hygiene_issue_count: int = 0
    pillar_scores: list[PillarScore] = Field(default_factory=list)
    estimated_waste_per_1k_visitors: WasteEstimate
    key_stats: list[KeyStat] = Field(default_factory=list)


class ModulesResult(BaseModel):
    crash: list[CheckFinding] = Field(default_factory=list)
    leak: list[CheckFinding] = Field(default_factory=list)
    bounce: list[CheckFinding] = Field(default_factory=list)
    slop: list[CheckFinding] = Field(default_factory=list)
    repo: list[CheckFinding] = Field(default_factory=list)


class HeroTurn(BaseModel):
    headline: Optional[str] = None
    briefing_lines: list[str]
    agent_fix_prompt: str
    cleanup_fix_prompt: Optional[str] = None


class ScanResponse(BaseModel):
    status: Literal["completed", "blocked_easter_egg", "rate_limited", "repo_mismatch", "error"]
    easter_egg_type: Optional[str] = None
    easter_egg_message: Optional[str] = None
    scan_id: Optional[str] = None
    target_url: str
    scanned_at: str
    cached: bool = False
    scan_mode: Literal["quick", "deep", "repo"] = "quick"
    target_platform: Literal["desktop", "mobile", "hybrid"] = "desktop"
    github_url: Optional[str] = None
    duration_sec: float = 0.0
    intercepted_writes_count: int = 0
    detected_stack: list[str] = Field(default_factory=list)
    verdict: Optional[Verdict] = None
    modules: Optional[ModulesResult] = None
    hero_turn: Optional[HeroTurn] = None
    before_after: Optional[BeforeAfterDelta] = None
    owner_token: Optional[str] = None
    is_public_masked: bool = False


class AuthRegisterRequest(BaseModel):
    email: str
    password: str
    nickname: str


class AuthLoginRequest(BaseModel):
    email: str
    password: str


class UserPublic(BaseModel):
    id: int
    email: str
    nickname: str


class ShowcaseCreateRequest(BaseModel):
    scan_id: str
    category: Literal["web", "app"]
    name: str
    pitch: str
    owner_token: Optional[str] = None


class ShowcaseUpdateRequest(BaseModel):
    category: Literal["web", "app"]
    name: str
    pitch: str


class ShowcaseItemOut(BaseModel):
    id: int
    scan_id: str
    target_url: str
    github_url: Optional[str] = None
    category: Literal["web", "app"]
    name: str
    pitch: str
    grade: Literal["DOA", "BLEEDING", "SPARED"]
    total_score: int
    benchmark_tier: str
    detected_stack: list[str] = Field(default_factory=list)
    upvotes: int = 0
    upvoted: bool = False
    is_mine: bool = False
    author_nickname: str = ""
    created_at: float = 0.0
    updated_at: float = 0.0
