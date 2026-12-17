import {
  GUARD_OPTIONS,
  MOOD_OPTIONS,
  PURPOSE_OPTIONS,
} from '../data/talismanRules'
import type { TalismanConfig } from '../types/hub'

/**
 * Compile a 4-axis TalismanConfig into a concrete system/starter prompt
 * ready to paste into AI coding tools or save as AGENTS.md.
 */
export function compileTalismanPrompt(config: TalismanConfig): string {
  const purpose = PURPOSE_OPTIONS.find((p) => p.id === config.purpose) ?? PURPOSE_OPTIONS[0]
  const mood = MOOD_OPTIONS.find((m) => m.id === config.mood) ?? MOOD_OPTIONS[0]
  const selectedGuards = GUARD_OPTIONS.filter((g) => config.talismans.includes(g.id))
  const trimmedReq = config.userRequest.trim()

  if (config.format === 'compact') {
    const lines: string[] = [
      `# Anti-Hero 비기닝 부적 (${purpose.label} · ${mood.label})`,
      '',
      '아래 실서비스 배포 기준을 어기지 말고 구현하라. 겉만 그럴듯한 데모/더미 코드를 금지한다.',
      '',
      '## 핵심 규칙',
      `- [목적: ${purpose.label}] ${purpose.compactRule}`,
      `- [디자인: ${mood.label}] ${mood.compactRule}`,
    ]

    for (const guard of selectedGuards) {
      lines.push(`- ${guard.compactRule}`)
    }

    lines.push(
      '- [일반 수칙] TODO·localhost 하드코딩·console.log 남용을 금지하고, 실제로 동작하는 최소 완성본을 작성하라.',
      '- [확인 후 수정] 기존 핵심 파일·설정·데이터를 삭제/대체해야 하면 임의로 지우지 말고 먼저 확인받으라.'
    )

    if (trimmedReq) {
      lines.push('', '## 만들고 싶은 서비스 / 기능 요청', trimmedReq)
    }

    return lines.join('\n')
  }

  const lines: string[] = [
    `# AGENTS.md — Anti-Hero 비기닝 부적 (${purpose.label})`,
    '',
    '> 배포 전 검문(Anti-Hero)에서 떨어지지 않도록 아래 목적·디자인·방어 규칙을 코드 작성 전부터 강제 적용하라.',
    '',
    `## 1. 서비스 목적 및 실서비스 기준 (${purpose.label})`,
    ...purpose.fullstackRules.map((rule) => `- ${rule}`),
    '',
    `## 2. UI · 디자인 제약 (${mood.label} / 권장 팔레트: ${mood.paletteHint})`,
    ...mood.fullstackRules.map((rule) => `- ${rule}`),
  ]

  if (selectedGuards.length > 0) {
    lines.push('', '## 3. 사공사자 방어 규칙 (실서비스 장애 예방)')
    for (const guard of selectedGuards) {
      lines.push(`### ${guard.label} (${guard.codes.join(', ')})`)
      for (const rule of guard.fullstackRules) {
        lines.push(`- ${rule}`)
      }
    }
  }

  lines.push(
    '',
    `## ${selectedGuards.length > 0 ? '4' : '3'}. 보안 헤더 및 코드 위생 기본값`,
    '- 배포 설정(vercel.json, next.config, nginx 또는 백엔드 미들웨어)에 X-Frame-Options(DENY/SAMEORIGIN), X-Content-Type-Options(nosniff), Referrer-Policy를 포함하라 (LK-06).',
    '- 미사용 파일·백업 파일·console.log·하드코딩된 localhost 주소를 남기지 마라 (GH-02~04).',
    '- 단일 컴포넌트/모듈이 500줄을 넘기지 않도록 책임 단위로 분리하라 (GH-05).',
    '',
    `## ${selectedGuards.length > 0 ? '5' : '4'}. 작업 완료 전 자가 점검 체크리스트`,
    '- [ ] 모든 버튼과 폼이 실제 동작하며 요청 중 중복 클릭이 잠기는가?',
    '- [ ] 브라우저 네트워크/소스에 비밀 키, .env 값, 무제한 유료 API 호출이 노출되지 않는가?',
    '- [ ] 390px 모바일 뷰포트에서 가로 스크롤 없이 모든 버튼(>=44px)이 눌리는가?',
    '- [ ] 기존 설정·모델·자산 파일을 임의로 삭제하지 않았는가? (필요 시 사용자 확인 후 처리)',
    '- [ ] 타입체크(tsc) 및 프로덕션 빌드(build)가 에러 없이 통과하는가?'
  )

  if (trimmedReq) {
    lines.push('', '## 만들고 싶은 서비스 / 기능 요청', trimmedReq)
  }

  return lines.join('\n')
}
