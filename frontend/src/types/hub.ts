export type TalismanPurpose = 'saas' | 'landing' | 'ai_tool' | 'commerce' | 'admin'

export type TalismanMood = 'toss_clean' | 'linear_dark' | 'editorial' | 'terminal' | 'warm_natural'

export type TalismanGuardId =
  | 'no_double_click'
  | 'no_billing_leak'
  | 'rls_shield'
  | 'mobile_390'
  | 'anti_slop'
  | 'safe_refactor'

export type TalismanFormat = 'compact' | 'fullstack'

export interface TalismanConfig {
  purpose: TalismanPurpose
  mood: TalismanMood
  talismans: TalismanGuardId[]
  format: TalismanFormat
  userRequest: string
}

export interface TalismanPreset {
  id: string
  label: string
  description: string
  config: Omit<TalismanConfig, 'userRequest'>
}

export type ArmoryCategory = 'ui' | 'motion' | 'visual' | 'guard' | 'launch'

export type ArmoryLicense = 'MIT' | 'Apache-2.0' | 'ISC' | 'BSD-3' | 'OFL-1.1'

export interface ArmoryItem {
  id: string
  name: string
  category: ArmoryCategory
  githubUrl: string
  license: ArmoryLicense
  stacks: string[]
  solvesDefects: string[]
  sagongComment: string
  whenToUse: string
  installCmd: string
  agentPrompt: string
  addedAt: string
  featured?: boolean
}
