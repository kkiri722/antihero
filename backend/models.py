from typing import Literal, Optional

from pydantic import BaseModel, Field

SoulAxis = Literal["frontend", "backend", "data", "system"]


class AxisBreakdown(BaseModel):
    frontend: int = Field(ge=0, le=100)
    backend: int = Field(ge=0, le=100)
    data: int = Field(ge=0, le=100)
    system: int = Field(ge=0, le=100)


class RepoTrait(BaseModel):
    id: str
    name: str
    default_effect: str
    inverted_effect: str


class RepoSoulProfile(BaseModel):
    owner: str
    repo: str
    mode: Literal["soul", "solo", "tourist"] = "soul"
    is_blank_slate: bool = False
    axes: AxisBreakdown
    main_axis: SoulAxis
    sub_axis: SoulAxis
    is_pureblood: bool = False
    max_hp: int = 100
    base_cooldown_mult: float = 1.0
    crit_chance: float = 0.05
    stars: int = 0
    days_inactive: int = 0
    open_issues: int = 0
    traits: list[RepoTrait] = Field(default_factory=list)
    recent_commits: list[str] = Field(default_factory=list)
    key_files: list[str] = Field(default_factory=list)
    summon_summary: str = ""
    github_url: Optional[str] = None


class SummonRequest(BaseModel):
    github_url: Optional[str] = Field(default=None, max_length=256)
