import {
  GUARD_OPTIONS,
  MOOD_OPTIONS,
  PURPOSE_OPTIONS,
  STACK_OPTIONS,
  TALISMAN_UPDATED_AT,
} from '../data/talismanRules'
import type { TalismanConfig } from '../types/hub'

/**
 * Compile a TalismanConfig into a ready-to-paste starter prompt or AGENTS.md.
 */
export function compileTalismanPrompt(config: TalismanConfig): string {
  const purpose = PURPOSE_OPTIONS.find((p) => p.id === config.purpose) ?? PURPOSE_OPTIONS[0]
  const stack = STACK_OPTIONS.find((s) => s.id === config.stack) ?? STACK_OPTIONS[0]
  const mood = MOOD_OPTIONS.find((m) => m.id === config.mood) ?? MOOD_OPTIONS[0]
  const selectedGuards = GUARD_OPTIONS.filter((g) => config.talismans.includes(g.id))
  const trimmedReq = config.userRequest.trim()

  if (config.format === 'compact') {
    const lines: string[] = [
      `# Anti-Hero 시작 프롬프트 (${purpose.label} · ${stack.label} · ${TALISMAN_UPDATED_AT} 기준)`,
      '',
      '아래 실서비스 배포 기준을 어기지 말고 구현하라. 겉만 그럴듯한 데모/더미 코드를 금지한다.',
      '',
      '## 핵심 규칙',
      `- [목적: ${purpose.label}] ${purpose.compactRule}`,
      `- ${stack.compactRule}`,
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

  let sectionNum = 1
  const nextSection = () => sectionNum++

  const lines: string[] = [
    `# AGENTS.md — Anti-Hero 시작 프롬프트 (${purpose.label} · ${TALISMAN_UPDATED_AT} 기준)`,
    '',
    '> 배포 전 검문(Anti-Hero)에서 떨어지지 않도록 아래 목적·스택·디자인·방어 규칙을 코드 작성 전부터 강제 적용하라.',
    '',
    `## ${nextSection()}. 서비스 목적 및 실서비스 기준 (${purpose.label})`,
    ...purpose.fullstackRules.map((rule) => `- ${rule}`),
    '',
    `## ${nextSection()}. 기술 스택 및 아키텍처 기준 (${stack.label})`,
    ...stack.fullstackRules.map((rule) => `- ${rule}`),
    '',
    `## ${nextSection()}. UI · 디자인 제약 (${mood.label} / 권장 팔레트: ${mood.paletteHint})`,
    ...mood.fullstackRules.map((rule) => `- ${rule}`),
  ]

  if (selectedGuards.length > 0) {
    lines.push('', `## ${nextSection()}. 사공사자 방어 규칙 (실서비스 장애 예방)`)
    for (const guard of selectedGuards) {
      lines.push(`### ${guard.label} (${guard.codes.join(', ')})`)
      for (const rule of guard.fullstackRules) {
        lines.push(`- ${rule}`)
      }
    }
  }

  lines.push(
    '',
    `## ${nextSection()}. 보안 헤더 및 코드 위생 기본값`,
    '- 배포 설정(vercel.json, next.config, nginx 또는 백엔드 미들웨어)에 X-Frame-Options(DENY/SAMEORIGIN), X-Content-Type-Options(nosniff), Referrer-Policy를 포함하라 (LK-06).',
    '- 최신 표준 스택(Next.js App Router 내장 metadata/sitemap.ts, React 19, Tailwind CSS v4, Zod, React Hook Form, TanStack Query, Better Auth 등)을 우선 사용하고 deprecated 패턴을 피하라.',
    '- 미사용 파일·백업 파일·console.log·하드코딩된 localhost 주소를 남기지 마라 (GH-02~04).',
    '- 단일 컴포넌트/모듈이 500줄을 넘기지 않도록 책임 단위로 분리하라 (GH-05).',
    '',
    `## ${nextSection()}. 작업 완료 전 자가 점검 체크리스트`,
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
