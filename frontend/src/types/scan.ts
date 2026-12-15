export type Grade = 'DOA' | 'BLEEDING' | 'SPARED'
export type Severity = 'critical' | 'warning' | 'info'

export interface CheckFinding {
  code: string
  passed: boolean
  severity: Severity
  title: string
  detail: string
  evidence_selector?: string | null
  screenshot_b64?: string | null
}

export interface WasteEstimate {
  extra_api_calls: number
  wasted_bandwidth_gb: number
}

export interface Verdict {
  grade: Grade
  headline: string
  slop_score: number
  estimated_waste_per_1k_visitors: WasteEstimate
}

export interface ModulesResult {
  crash: CheckFinding[]
  leak: CheckFinding[]
  bounce: CheckFinding[]
  slop: CheckFinding[]
}

export interface HeroTurn {
  briefing_lines: string[]
  agent_fix_prompt: string
}

export interface ScanResponse {
  status: 'completed' | 'blocked_easter_egg' | 'rate_limited' | 'error'
  easter_egg_message?: string | null
  target_url: string
  scanned_at: string
  cached: boolean
  duration_sec: number
  intercepted_writes_count: number
  verdict?: Verdict | null
  modules?: ModulesResult | null
  hero_turn?: HeroTurn | null
}
