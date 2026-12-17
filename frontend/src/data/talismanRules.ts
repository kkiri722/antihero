import type {
  TalismanConfig,
  TalismanFormat,
  TalismanGuardId,
  TalismanMood,
  TalismanPreset,
  TalismanPurpose,
} from '../types/hub'

export interface PurposeOption {
  id: TalismanPurpose
  label: string
  summary: string
  compactRule: string
  fullstackRules: string[]
}

export interface MoodOption {
  id: TalismanMood
  label: string
  summary: string
  paletteHint: string
  compactRule: string
  fullstackRules: string[]
}

export interface GuardOption {
  id: TalismanGuardId
  label: string
  codes: string[]
  summary: string
  compactRule: string
  fullstackRules: string[]
}

export interface FormatOption {
  id: TalismanFormat
  label: string
  targetTools: string
  summary: string
}

export const PURPOSE_OPTIONS: ReadonlyArray<PurposeOption> = [
  {
    id: 'saas',
    label: 'SaaS · 웹앱',
    summary: '인증·소유권 검증, 로딩/에러/빈 상태 필수',
    compactRule: '모든 데이터 화면에 로딩·에러·빈 상태 UI를 넣고, 수정/삭제 API는 서버 세션 소유권을 검증하라.',
    fullstackRules: [
      '모든 비동기 목록·상세 화면은 로딩 스켈레톤, 에러 복구 버튼, 빈 상태(Empty State)를 반드시 구현하라.',
      '사용자별 데이터 조회·수정·삭제는 클라이언트 userId 파라미터를 믿지 말고 서버 세션/토큰 소유권으로 검증하라.',
      '대시보드는 핵심 KPI 1~2개와 주 액션 1개 위계로 정리하고 불필요한 위젯 나열을 피하라.',
    ],
  },
  {
    id: 'landing',
    label: '랜딩 · 소개',
    summary: '3초 내 핵심 가치, 모바일 첫 화면 CTA, OG 태그',
    compactRule: '첫 화면(Above-the-fold) 3초 안에 핵심 가치와 주 CTA를 노출하고 OG 메타태그(title, description, image)를 필수 설정하라.',
    fullstackRules: [
      'PC·모바일(390px) 모두 첫 화면 스크롤 없이 핵심 헤드라인, 1줄 설명, 주 CTA 버튼이 보이도록 배치하라.',
      'index.html 또는 루트 레이아웃에 og:title, og:description, og:image, twitter:card 메타태그를 실제 서비스 문구로 채워라.',
      '히어로 섹션에 가짜 실시간 사용자 수나 확인되지 않은 고객사 로고 배지를 지어내지 마라.',
    ],
  },
  {
    id: 'ai_tool',
    label: 'AI 툴 · 챗봇',
    summary: 'API 키 서버 격리, 스트리밍 피드백, Rate Limit',
    compactRule: 'LLM/외부 유료 API 키는 절대 프론트엔드 번들에 넣지 말고 서버 프록시 + 요청 횟수 제한(Rate Limit)을 걸어라.',
    fullstackRules: [
      'OpenAI/Gemini 등 유료 API 호출은 반드시 서버 라우트/백엔드 프록시 뒤로 숨기고 VITE_/NEXT_PUBLIC_ 키를 금지하라.',
      'AI 응답 대기 중 로딩/스트리밍 인디케이터와 취소·재시도 경로, 타임아웃 에러 안내를 명확히 제공하라.',
      '익명 무제한 호출이 열리지 않도록 IP/유저 단위 Rate Limit과 일일 사용량 상한 가드를 적용하라.',
    ],
  },
  {
    id: 'commerce',
    label: '결제 · 예약 · 폼',
    summary: '중복 클릭 차단, 멱등키/약관 동의, 입력값 검증',
    compactRule: '결제·예약·제출 버튼은 클릭 즉시 disabled 잠금 + 멱등 처리하고, 입력값·필수 약관 동의를 서버에서도 검증하라.',
    fullstackRules: [
      '결제/주문/예약 버튼은 제출 직후 즉시 잠그고(in-flight lock) 서버에서 동일 요청 중복 생성을 막아라.',
      '금액·수량·할인율·결제 상태는 절대 클라이언트 요청 값을 그대로 믿지 말고 서버 DB 가격과 웹훅 서명으로 확정하라.',
      '입력 폼은 빈 값·비정상 길이·특수문자 경계값을 스키마(Zod 등)로 검증하고 실패 원인을 필드 바로 아래에 표시하라.',
    ],
  },
  {
    id: 'admin',
    label: '어드민 · 내부 툴',
    summary: '표 가독성, tabular-nums, 삭제 2차 확인',
    compactRule: '숫자 열은 tabular-nums로 정렬하고, 삭제·초기화 등 파괴적 작업은 2차 확인 모달과 관리자 권한 체크를 강제하라.',
    fullstackRules: [
      '테이블·로그·정산 수치는 font-variant-numeric: tabular-nums를 적용해 자릿수 정렬이 흔들리지 않게 하라.',
      '삭제·권한 변경·환불 등 되돌릴 수 없는 작업은 반드시 2차 확인 모달(대상 이름 확인 등)을 거쳐 실행하라.',
      '/admin 경로 및 관리자 API는 UI 숨김에 그치지 말고 서버 측 관리자 Role 검증을 먼저 통과해야 접근되게 하라.',
    ],
  },
]

export const MOOD_OPTIONS: ReadonlyArray<MoodOption> = [
  {
    id: 'toss_clean',
    label: '토스식 클린 화이트',
    summary: '넉넉한 여백, 1포인트 컬러, 카드 중첩 최소',
    paletteHint: '#FFFFFF / #F4F5F7 + #111827 + 단일 포인트',
    compactRule: '밝은 단색 배경(#FFFFFF/#F9FAFB)에 여백을 넓게 쓰고, 포인트 컬러 1개와 굵은 타이포 위계만으로 구성하라. 카드 안에 카드 중첩 금지.',
    fullstackRules: [
      '배경은 순백/미색(#FFFFFF, #F4F5F7) 위주로 두고, 포인트 컬러는 주요 CTA와 핵심 수치 1종에만 제한 사용하라.',
      '카드 안에 또 다른 카드를 2중 이상 중첩하지 말고, 선(border)보다 여백과 폰트 크기/굵기 차이로 구역을 나눠라.',
      '무지개 그라데이션, 네온 글로우, 장식용 아이콘 박스 남발을 금지하라.',
    ],
  },
  {
    id: 'linear_dark',
    label: 'Linear식 칼각 다크',
    summary: '무광 다크 배경, 1px 미세 보더, 보라 글로우 금지',
    paletteHint: '#0B0D10 + #14171D + 1px #242A38',
    compactRule: '무광 다크 배경(#0B0D10)과 1px 미세 보더로 칼각 레이아웃을 유지하라. 보라색 AI 그라데이션과 blur 글로우 배경 금지.',
    fullstackRules: [
      '배경은 깊은 무광 다크(#0B0D10/#080808), 표면은 한 톤 위(#12151C), 구분은 1px 미세 보더로 정리하라.',
      '전형적인 AI 보라-파랑 그라데이션 버튼/텍스트, 배경 원형 blur-3xl 글로우 효과를 절대 사용하지 마라.',
      '모서리 반경은 절제된 작은 값(2px~6px)을 통일감 있게 유지하고 과도한 rounded-2xl/3xl 카드 남발을 피하라.',
    ],
  },
  {
    id: 'editorial',
    label: '에디토리얼 매거진',
    summary: '타이포 대비, 비대칭 그리드, 뻔한 3열 카드 금지',
    paletteHint: '#FAF9F6 / #111111 + 1px 룰러',
    compactRule: '큰 헤드라인과 정갈한 본문 대비, 1px 구분선 기반 비대칭 그리드를 쓰고 뻔한 아이콘+제목+설명 3열 카드 배치를 피하라.',
    fullstackRules: [
      '히어로 아래에 기계적으로 복붙하는 "아이콘 뱃지 + 제목 + 2줄 설명" 3열 카드 그리드를 쓰지 마라.',
      '큰 제목 타이포그래피와 좁은 본문 칼럼(max-w-prose), 가는 1px 수평/수직선으로 잡지 같은 위계를 만들어라.',
      '텍스트 줄바꿈은 한글 단어 단위가 끊기지 않도록 word-break: keep-all을 기본 적용하라.',
    ],
  },
  {
    id: 'terminal',
    label: '미니멀 터미널',
    summary: '모노스페이스 포인트, 높은 밀도, 장식 절제',
    paletteHint: '#080808 + #F5C542 / #4ADE80 + Monospace',
    compactRule: '상태·수치·코드는 모노스페이스 폰트로 밀도 있게 배치하고, 불필요한 장식 애니메이션이나 둥근 뱃지를 배제하라.',
    fullstackRules: [
      '라벨·상태·시간·지표는 고정폭(monospace) 폰트와 각진 2px 보더로 터미널 콘솔처럼 명료하게 표시하라.',
      '장식용 떠다니는 카드 애니메이션 대신 즉시 반응하는 hover·상태 전이만 사용하라.',
      '정보 밀도를 높이되 행간(leading-relaxed)과 구분선으로 스캔 가능성을 지켜라.',
    ],
  },
  {
    id: 'warm_natural',
    label: '따뜻한 내추럴',
    summary: '미색 배경(#FAF8F5), 낮은 채도, 과한 그림자 제거',
    paletteHint: '#FAF8F5 + #1F1E1C + 절제된 어스 톤',
    compactRule: '따뜻한 미색 배경(#FAF8F5)과 낮은 채도 팔레트를 사용하고, shadow-xl 같은 무거운 드롭 섀도우를 모두 제거하라.',
    fullstackRules: [
      '차가운 순백 대신 따뜻한 아이보리(#FAF8F5) 바탕에 잉크색(#1F1E1C) 텍스트로 피로도를 낮춰라.',
      'shadow-lg/xl 같은 뜬 그림자를 쓰지 말고 1px 연한 테두리나 은은한 배경 명도 차이만 사용하라.',
      '차분하고 솔직한 한국어 문체를 유지하며 과장된 감탄사와 이모지 남발을 금지하라.',
    ],
  },
]

export const GUARD_OPTIONS: ReadonlyArray<GuardOption> = [
  {
    id: 'no_double_click',
    label: '광클 봉인 부적',
    codes: ['CR-01', 'CR-05'],
    summary: '모든 제출·결제 버튼 요청 중 disabled 잠금, 데드 버튼 금지',
    compactRule: '[CR-01/CR-05] 모든 폼 제출·결제·저장 버튼은 요청 중 즉시 disabled 잠금하고, 클릭해도 반응 없는 빈 버튼/데드 링크를 남기지 마라.',
    fullstackRules: [
      '모든 쓰기(POST/PUT/PATCH/DELETE) 버튼은 클릭 즉시 loading 상태로 잠그고(disabled + 중복 클릭 차단), 완료/에러 시에만 해제하라 (CR-01).',
      '동작하지 않는 onClick={() => {}} 데드 버튼, href="#" 더미 링크, NaN이 노출되는 계산 로직을 절대 남기지 마라 (CR-05).',
    ],
  },
  {
    id: 'no_billing_leak',
    label: '과금 폭탄 차단 부적',
    codes: ['LK-01', 'LK-03', 'LK-08'],
    summary: '클라이언트 키 노출 금지, useEffect 무한 호출 차단, 서버 프록시',
    compactRule: '[LK-01/LK-03/LK-08] 비밀 키/소스맵 프론트 노출 금지, useEffect 의존성 누락으로 인한 API 무한 호출 금지, 유료 API는 서버 프록시 뒤로 숨겨라.',
    fullstackRules: [
      '프론트엔드 번들에 API 시크릿 키, 관리자 토큰, 프로덕션 sourcemap이 포함되지 않도록 환경변수 접두사를 엄격히 분리하라 (LK-03).',
      'useEffect 의존성 배열에 매 렌더 새로 생기는 객체/함수를 넣어 동일 API가 무한/중복 호출되지 않게 하라 (LK-01).',
      'LLM·유료 외부 API 라우트는 반드시 인증 또는 Rate Limit 가드를 거쳐 호출되도록 구현하라 (LK-08).',
    ],
  },
  {
    id: 'rls_shield',
    label: 'DB 철벽 부적',
    codes: ['LK-07', 'LK-11'],
    summary: 'Supabase RLS 활성화, user_metadata 신뢰 금지, 액션 가드',
    compactRule: '[LK-07/LK-11] DB 테이블은 RLS를 기본 활성화하고 auth.uid()로 검증하라. user_metadata 권한 신뢰 및 무인증 Server Action 금지.',
    fullstackRules: [
      'Supabase 테이블 생성 SQL에는 반드시 ENABLE ROW LEVEL SECURITY와 SELECT/INSERT/UPDATE/DELETE 정책을 함께 작성하라 (LK-07).',
      '유저가 수정할 수 있는 user_metadata에서 role/plan을 읽지 말고 app_metadata 또는 서버 DB 테이블로 권한을 판별하라 (LK-07).',
      'Next.js "use server" 변경 액션이나 API 핸들러 첫 줄에는 항상 세션·소유권 검증을 배치하라 (LK-11).',
    ],
  },
  {
    id: 'mobile_390',
    label: '모바일 390px 생존 부적',
    codes: ['BN-01', 'BN-02', 'SL-03'],
    summary: '390px 가로 스크롤 금지, 44px 터치 영역, 한글 keep-all',
    compactRule: '[BN-01/BN-02] 390px 모바일에서 가로 스크롤(overflow-x)이 절대 생기지 않게 하고, 버튼 높이 44px+ 확보·첫 화면 가림 팝업을 금지하라.',
    fullstackRules: [
      '뷰포트 390px 기준 documentElement.scrollWidth <= innerWidth를 유지해 가로 스크롤 넘침을 0건으로 막아라 (BN-01).',
      '모바일에서 누르는 모든 버튼·링크·탭은 최소 44x44px(최소 36px 이상) 터치 타깃과 충분한 간격을 확보하라 (BN-01).',
      '접속 직후 화면을 가리는 강제 모달/뉴스레터 팝업을 띄우지 말고, 한국어 UI에는 word-break: keep-all과 tabular-nums를 적용하라 (BN-02).',
    ],
  },
  {
    id: 'anti_slop',
    label: 'AI 슬롭 퇴마 부적',
    codes: ['SL-01', 'SL-02', 'SL-04'],
    summary: '보라 그라데이션·✨🚀 배지·상투적 AI 카피 전면 금지',
    compactRule: '[SL-01~04] ✨🚀 이모지 배지, "혁신적 올인원 AI 솔루션" 같은 상투 카피, 과한 rounded-2xl 카드와 보라-청록 그라데이션을 전면 금지하라.',
    fullstackRules: [
      '"차세대", "혁신적인", "올인원", "강력한 기능", "지금 바로 경험하세요" 같은 뻔한 AI 홍보 문구를 쓰지 말고 구체적 기능/동작을 쉬운 한국어로 적으라.',
      '제목이나 뱃지 옆에 ✨, 🚀, 💡, 🔥 이모지를 기계적으로 붙이지 말고 필요한 곳엔 SVG 아이콘이나 텍스트 라벨만 쓰라.',
      '모든 섹션을 똑같은 3열 둥근 카드(rounded-2xl + shadow)로 복붙하지 말고 정보 성격에 맞는 레이아웃을 선택하라.',
    ],
  },
  {
    id: 'safe_refactor',
    label: '보호 자산 수호 부적',
    codes: ['DO_NOT_TOUCH'],
    summary: '기존 설정·모델·CI 파일 임의 삭제 금지, 확인 후 수정',
    compactRule: '[안전 수칙] 요청받지 않은 기존 설정·DB 스키마·CI·자산 파일을 임의로 삭제하거나 덮어쓰지 말고, 정리 전 반드시 먼저 물어보라.',
    fullstackRules: [
      '기존 .env*, CI/배포 설정, DB 마이그레이션, 인증/결제 모듈, 에셋 파일은 명시적 지시 없이 임의로 삭제·재작성하지 마라.',
      '중복이나 미사용 파일을 발견해도 임의로 지우지 말고 목록과 참조 여부를 먼저 보고해 사용자 확인을 받은 뒤 처리하라.',
      '변경 작업은 요청된 파일 범위 안에서 최소 diff로 수행하고 기존 주석·문서를 임의로 날리지 마라.',
    ],
  },
]

export const FORMAT_OPTIONS: ReadonlyArray<FormatOption> = [
  {
    id: 'compact',
    label: '압축형 (20~25줄)',
    targetTools: 'Lovable · Bolt · v0',
    summary: '초기 채팅창 1회 붙여넣기에 맞춘 핵심 규칙 압축본',
  },
  {
    id: 'fullstack',
    label: '풀스택형 (AGENTS.md)',
    targetTools: 'Cursor · Claude Code · Antigravity',
    summary: '구현 수칙 + 보안 헤더 + 완료 전 자가 점검 체크리스트 포함',
  },
]

export const TALISMAN_PRESETS: ReadonlyArray<TalismanPreset> = [
  {
    id: 'vibe_saas',
    label: '🔥 바이브코딩 SaaS 국밥',
    description: 'SaaS + 다크 칼각 + 광클·과금·RLS·모바일·슬롭 5종 방어',
    config: {
      purpose: 'saas',
      mood: 'linear_dark',
      talismans: ['no_double_click', 'no_billing_leak', 'rls_shield', 'mobile_390', 'anti_slop'],
      format: 'fullstack',
    },
  },
  {
    id: 'ai_billing_shield',
    label: '💸 AI 요금폭탄 철벽',
    description: 'AI 툴 + 터미널 + API 키·무한호출·광클·RLS 집중 방어',
    config: {
      purpose: 'ai_tool',
      mood: 'terminal',
      talismans: ['no_billing_leak', 'no_double_click', 'rls_shield'],
      format: 'fullstack',
    },
  },
  {
    id: 'clean_landing',
    label: '✨ AI 티 0% 랜딩',
    description: '랜딩 + 토스식 클린 + AI 슬롭 제거·모바일 390px',
    config: {
      purpose: 'landing',
      mood: 'toss_clean',
      talismans: ['anti_slop', 'mobile_390'],
      format: 'compact',
    },
  },
  {
    id: 'hackathon_24h',
    label: '⚡ 해커톤 24h 생존',
    description: 'SaaS + 토스식 클린 + 광클 차단·모바일 생존 (초고속 압축)',
    config: {
      purpose: 'saas',
      mood: 'toss_clean',
      talismans: ['no_double_click', 'mobile_390'],
      format: 'compact',
    },
  },
  {
    id: 'safe_surgery',
    label: '🛠️ 기존 코드 수술용 안전',
    description: '기존 자산 삭제 금지 + 과금·RLS 방어 우선 적용',
    config: {
      purpose: 'saas',
      mood: 'linear_dark',
      talismans: ['safe_refactor', 'no_billing_leak', 'rls_shield'],
      format: 'fullstack',
    },
  },
]

export const DEFAULT_TALISMAN_CONFIG: TalismanConfig = {
  ...TALISMAN_PRESETS[0].config,
  userRequest: '',
}
