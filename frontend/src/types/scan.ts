export type Grade = 'DOA' | 'BLEEDING' | 'SPARED'
export type Severity = 'critical' | 'warning' | 'info'
export type TargetPlatform = 'hybrid' | 'desktop' | 'mobile'

export type FindingStatus = 'pass' | 'fail' | 'na' | 'skipped'
export type FindingAxis = 'release' | 'hygiene' | 'slop'

export interface CheckFinding {
  code: string
  passed: boolean
  status?: FindingStatus
  axis?: FindingAxis
  severity: Severity
  title: string
  detail: string
  metric?: string | null
  evidence_selector?: string | null
  screenshot_b64?: string | null
}

export interface WasteEstimate {
  extra_api_calls: number
  wasted_bandwidth_gb: number
}

export interface KeyStat {
  label: string
  value: string
  tone: 'danger' | 'warn' | 'muted'
}

export interface PillarScore {
  key: 'crash' | 'leak' | 'bounce' | 'repo' | 'design'
  label: string
  score: number
  max_score: number
  tone: 'ok' | 'info' | 'warn' | 'danger'
}

export interface Verdict {
  grade: Grade
  headline: string
  slop_score: number
  design_score?: number
  survival_score?: number
  top_percent?: number
  total_score?: number
  site_profile?: string | null
  benchmark_tier?: string
  benchmark_comment?: string
  applicable_count?: number
  total_core_count?: number
  skipped_count?: number
  auth_wall_detected?: boolean
  hygiene_issue_count?: number
  pillar_scores?: PillarScore[]
  estimated_waste_per_1k_visitors: WasteEstimate
  key_stats?: KeyStat[]
}

export interface ModulesResult {
  crash: CheckFinding[]
  leak: CheckFinding[]
  bounce: CheckFinding[]
  slop: CheckFinding[]
  repo?: CheckFinding[]
}

export interface HeroTurn {
  briefing_lines: string[]
  agent_fix_prompt: string
  cleanup_fix_prompt?: string | null
}

export interface BeforeAfterDelta {
  prev_grade: Grade
  prev_score: number
  prev_tier: string
  grade_improved: boolean
  score_delta: number
  fixed_critical_count?: number
}

export interface ScanResponse {
  status: 'completed' | 'blocked_easter_egg' | 'rate_limited' | 'repo_mismatch' | 'error'
  easter_egg_type?: string | null
  easter_egg_message?: string | null
  scan_id?: string | null
  target_url: string
  scanned_at: string
  cached: boolean
  scan_mode?: 'quick' | 'deep' | 'repo'
  target_platform?: TargetPlatform
  github_url?: string | null
  duration_sec: number
  intercepted_writes_count: number
  detected_stack?: string[]
  verdict?: Verdict | null
  modules?: ModulesResult | null
  hero_turn?: HeroTurn | null
  before_after?: BeforeAfterDelta | null
  owner_token?: string | null
  is_public_masked?: boolean
}

export interface AuthUser {
  id: number
  email: string
  nickname: string
}

export type ShowcaseCategory = 'web' | 'app'
export type ShowcaseSort = 'latest' | 'score' | 'votes'

export interface ShowcaseItem {
  id: number
  scan_id: string
  target_url: string
  github_url?: string | null
  category: ShowcaseCategory
  name: string
  pitch: string
  grade: Grade
  total_score: number
  benchmark_tier: string
  detected_stack: string[]
  upvotes: number
  upvoted: boolean
  is_mine: boolean
  author_nickname: string
  created_at: number
  updated_at: number
}
