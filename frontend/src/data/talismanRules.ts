import type {
  TalismanConfig,
  TalismanFormat,
  TalismanGuardId,
  TalismanMood,
  TalismanPreset,
  TalismanPurpose,
  TalismanStack,
} from '../types/hub'

export interface PurposeOption {
  id: TalismanPurpose
  label: string
  summary: string
  recommendedGuards: TalismanGuardId[]
  compactRule: string
  fullstackRules: string[]
}

export interface StackOption {
  id: TalismanStack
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

export const TALISMAN_UPDATED_AT = '2026.12.17'

export const PURPOSE_OPTIONS: ReadonlyArray<PurposeOption> = [
  {
    id: 'saas',
    label: 'SaaS · 웹앱',
    summary: '로그인·구독·대시보드 상태 관리 필수',
    recommendedGuards: ['no_double_click', 'no_billing_leak', 'rls_shield', 'mobile_390', 'anti_slop', 'error_resilience'],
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
    summary: '3초 내 핵심 가치, 첫 화면 CTA, 검색·공유 최적화',
    recommendedGuards: ['anti_slop', 'mobile_390', 'seo_og_ready', 'perf_lightweight'],
    compactRule: '첫 화면(Above-the-fold) 3초 안에 핵심 가치와 주 CTA를 노출하고 OG 메타태그(title, description, image)를 필수 설정하라.',
    fullstackRules: [
      'PC·모바일(390px) 모두 첫 화면 스크롤 없이 핵심 헤드라인, 1줄 설명, 주 CTA 버튼이 보이도록 배치하라.',
      '메타데이터에 og:title, og:description, og:image, twitter:card를 실제 서비스 문구로 채워라.',
      '히어로 섹션에 가짜 실시간 사용자 수나 확인되지 않은 고객사 로고 배지를 지어내지 마라.',
    ],
  },
  {
    id: 'ai_tool',
    label: 'AI 툴 · 챗봇',
    summary: 'API 키 서버 격리, 스트리밍 피드백, 호출 제한',
    recommendedGuards: ['no_billing_leak', 'no_double_click', 'rls_shield', 'error_resilience', 'mobile_390'],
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
    summary: '광클 중복 결제 차단, 서버 금액 확정, 입력값 검증',
    recommendedGuards: ['no_double_click', 'no_billing_leak', 'rls_shield', 'mobile_390', 'error_resilience'],
    compactRule: '결제·예약·제출 버튼은 클릭 즉시 disabled 잠금 + 멱등 처리하고, 입력값·필수 약관 동의를 서버에서도 검증하라.',
    fullstackRules: [
      '결제/주문/예약 버튼은 제출 직후 즉시 잠그고(in-flight lock) 서버에서 동일 요청 중복 생성을 막아라.',
      '금액·수량·할인율·결제 상태는 절대 클라이언트 요청 값을 그대로 믿지 말고 서버 DB 가격과 웹훅 서명으로 확정하라.',
      '입력 폼은 빈 값·비정상 길이·특수문자 경계값을 스키마(Zod + React Hook Form)로 검증하고 실패 원인을 필드 바로 아래에 표시하라.',
    ],
  },
  {
    id: 'community',
    label: '커뮤니티 · 게시판',
    summary: 'XSS 입력 정제, 작성자 소유권, 신고·무한스크롤',
    recommendedGuards: ['rls_shield', 'no_double_click', 'error_resilience', 'mobile_390', 'seo_og_ready'],
    compactRule: '게시글/댓글 수정·삭제는 서버에서 작성자 auth.uid()를 검증하고, 사용자 입력 HTML/마크다운은 XSS 이스케이프 처리하라.',
    fullstackRules: [
      '게시글·댓글·프로필의 생성/수정/삭제 API는 요청자 본인이 작성자인지 서버 DB/RLS에서 반드시 검증하라.',
      '사용자 입력 텍스트는 dangerouslySetInnerHTML 사용을 금지하고 안전한 텍스트 렌더링 또는 DOMPurify 정제를 거치라.',
      '연속 등록·좋아요 연타를 막기 위해 버튼 낙관적 업데이트(Optimistic UI)와 중복 요청 잠금을 함께 구현하라.',
    ],
  },
  {
    id: 'admin',
    label: '어드민 · 내부 툴',
    summary: '표 정렬(tabular-nums), 삭제 2차 확인, 관리자 권한 검증',
    recommendedGuards: ['rls_shield', 'no_double_click', 'safe_refactor', 'error_resilience'],
    compactRule: '숫자 열은 tabular-nums로 정렬하고, 삭제·초기화 등 파괴적 작업은 2차 확인 모달과 관리자 권한 체크를 강제하라.',
    fullstackRules: [
      '테이블·로그·정산 수치는 font-variant-numeric: tabular-nums를 적용해 자릿수 정렬이 흔들리지 않게 하라.',
      '삭제·권한 변경·환불 등 되돌릴 수 없는 작업은 반드시 2차 확인 모달(대상 이름 확인 등)을 거쳐 실행하라.',
      '/admin 경로 및 관리자 API는 UI 숨김에 그치지 말고 서버 측 관리자 Role 검증을 먼저 통과해야 접근되게 하라.',
    ],
  },
  {
    id: 'portfolio',
    label: '포트폴리오 · 블로그',
    summary: '모바일 가독성, 빠른 이미지 로딩, SNS 공유 썸네일',
    recommendedGuards: ['anti_slop', 'seo_og_ready', 'perf_lightweight', 'mobile_390'],
    compactRule: '과도한 3D/애니메이션으로 초기 로딩을 늦추지 말고, WebP/AVIF 최적화와 동적 OG 미리보기를 필수 적용하라.',
    fullstackRules: [
      '히어로·프로젝트 썸네일은 WebP/AVIF로 경량화하고, 아래 섹션 이미지는 loading="lazy"를 적용하라.',
      '글·프로젝트 상세마다 고유 제목/요약/OG 이미지 메타태그가 바뀌도록 구성하라.',
      '장식용 화려함보다 작업물 스크린샷, 문제 해결 과정, 라이브/GitHub 링크의 시인성을 최우선으로 두라.',
    ],
  },
]

export const STACK_OPTIONS: ReadonlyArray<StackOption> = [
  {
    id: 'nextjs_supabase',
    label: 'Next.js + Supabase',
    summary: 'App Router · Server Actions · RLS · Vercel 배포 정석',
    compactRule: '[스택: Next.js App Router + Supabase] "use server" 액션 첫 줄에 supabase.auth.getUser() 검증을 두고, 모든 테이블에 RLS를 켜라.',
    fullstackRules: [
      'Next.js App Router 표준(Server Components 기본, 상호작용 영역만 "use client")을 따르고 구버전 Pages Router나 next-sitemap 대신 내장 metadata/sitemap.ts를 사용하라.',
      '"use server" 변경 함수와 Route Handler 첫 줄에는 getSession()이 아닌 서버 검증된 supabase.auth.getUser()와 소유권 체크를 배치하라 (LK-11).',
      'Supabase 브라우저 클라이언트에서는 ANON_KEY만 쓰고, SERVICE_ROLE_KEY는 절대 NEXT_PUBLIC_이나 클라이언트 코드에 두지 마라.',
    ],
  },
  {
    id: 'vite_react',
    label: 'React 19 + Vite + Tailwind',
    summary: '빠른 SPA · TanStack Query · Cloudflare/Vercel 정적 호스팅',
    compactRule: '[스택: React 19 + Vite] useEffect 직접 fetch 남발 대신 TanStack Query를 쓰고, 시크릿 키가 필요한 호출은 별도 백엔드/Workers 프록시로 넘겨라.',
    fullstackRules: [
      '데이터 패칭·캐싱·중복 호출 차단은 생 useEffect 대신 TanStack Query(useQuery/useMutation)로 처리해 무한 루프(LK-01)를 막아라.',
      'VITE_ 환경변수는 빌드 시 브라우저 번들에 공개되므로 공개 가능한 URL/공개키 외의 모든 API 시크릿을 금지하라 (LK-03).',
      '라우트 단위 코드 스플리팅(React.lazy)과 Vite 프로덕션 sourcemap 비활성화로 번들 비만을 방지하라.',
    ],
  },
  {
    id: 'nextjs_prisma',
    label: 'Next.js + Prisma + Auth',
    summary: '관계형 DB · Zod 스키마 · Better Auth 풀스택',
    compactRule: '[스택: Next.js + Prisma] API/액션 입력은 Zod로 검증하고 인증은 Better Auth 등 검증된 세션 라이브러리를 쓰며 Prisma 인스턴스는 싱글턴으로 재사용하라.',
    fullstackRules: [
      '개발 환경 핫 리로드 커넥션 고갈을 막기 위해 globalThis 싱글턴 PrismaClient 패턴을 사용하고, DB 응답에서 비밀번호 해시/내부 필드를 select/omit으로 제외하라.',
      '모든 Route Handler·Server Action 요청 페이로드는 Zod.safeParse()로 검증한 뒤 DB 트랜잭션을 실행하라.',
      '자체 JWT 문자열 수동 서명 대신 Better Auth(또는 검증된 세션 어댑터)와 HttpOnly·SameSite=Lax 쿠키를 사용하라.',
    ],
  },
  {
    id: 'lovable_bolt',
    label: 'Lovable · Bolt · v0',
    summary: '노코드·프롬프트 빌더 채팅창 1회 투입 최적화',
    compactRule: '[스택: AI 빌더] 가짜 mock 데이터/더미 버튼을 완성된 것처럼 남기지 말고, 환경변수가 비어 있으면 추측하지 말고 명확히 요구하라.',
    fullstackRules: [
      '실제 API 연동 전 임시 배열이나 console.log만 찍는 가짜 제출 핸들러를 "구현 완료"처럼 남기지 마라 (CR-05).',
      'Supabase 또는 외부 API 연결 시 비밀 키를 프론트 코드 안에 하드코딩하지 말고 안전한 서버 함수(Edge Function 등)로 분리하라.',
      '생성된 UI에 기본 보라 그라데이션·이모지 배지(✨🚀)를 넣지 말고 깔끔한 타이포와 여백으로 마감하라.',
    ],
  },
  {
    id: 'python_fastapi',
    label: 'FastAPI + React 풀스택',
    summary: 'Python 백엔드 API · Pydantic · CORS/Rate Limit',
    compactRule: '[스택: FastAPI + React] 입력은 Pydantic BaseModel로 검증하고 CORS allow_origins=["*"]와 스택트레이스 노출을 금지하라.',
    fullstackRules: [
      'FastAPI 엔드포인트 입력은 Pydantic 모델로 엄격 검증하고, 500 예외 응답에 내부 파일 경로나 traceback을 그대로 내보내지 마라 (CR-04).',
      'CORSMiddleware에서 allow_credentials=True일 때 allow_origins=["*"]를 금지하고 실제 허용 도메인만 명시하라.',
      '무거운 I/O·외부 호출은 비동기(httpx)와 타임아웃을 명시하고 비용 발생 엔드포인트에 요청 제한(Rate Limit)을 걸어라.',
    ],
  },
  {
    id: 'auto_any',
    label: '아직 미정 / AI 추천',
    summary: '2026.12.17 기준 가장 안정적인 최신 표준 스택 자동 선택',
    compactRule: '[스택: 최신 표준] React 19 + TypeScript + Tailwind CSS v4 + Zod 조합을 기본으로 쓰고 deprecated 패키지 대신 현역 표준만 사용하라.',
    fullstackRules: [
      '작업 시작 전 프로젝트에 이미 존재하는 package.json/프레임워크를 먼저 읽고, 새 프로젝트라면 2026.12.17 기준 검증된 현역 표준(React 19, TypeScript strict, Tailwind v4, Zod)을 선택하라.',
      'deprecated된 구형 라이브러리(Pages Router 중심 도구, next-sitemap 등) 대신 현재 공식 권장 API를 우선 사용하라.',
      '핵심 도메인 로직과 UI·API 경계를 분리해 나중에 백엔드나 DB를 붙여도 갈아엎지 않게 설계하라.',
    ],
  },
]

export const MOOD_OPTIONS: ReadonlyArray<MoodOption> = [
  {
    id: 'toss_clean',
    label: '토스식 클린 화이트',
    summary: '넉넉한 여백, 1포인트 컬러, 카드 중첩 최소',
    paletteHint: '#FFFFFF / #F4F5F7 + #2563EB',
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
    paletteHint: '#0B0D10 + #14171D + #38BDF8',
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
    paletteHint: '#FAF9F6 + #D6D3CD + #111111',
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
    paletteHint: '#080808 + #F5C542 + #4ADE80',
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
    paletteHint: '#FAF8F5 + #E6E1D8 + #8C5E3C',
    compactRule: '따뜻한 미색 배경(#FAF8F5)과 낮은 채도 팔레트를 사용하고, shadow-xl 같은 무거운 드롭 섀도우를 모두 제거하라.',
    fullstackRules: [
      '차가운 순백 대신 따뜻한 아이보리(#FAF8F5) 바탕에 잉크색(#1F1E1C) 텍스트로 피로도를 낮춰라.',
      'shadow-lg/xl 같은 뜬 그림자를 쓰지 말고 1px 연한 테두리나 은은한 배경 명도 차이만 사용하라.',
      '차분하고 솔직한 한국어 문체를 유지하며 과장된 감탄사와 이모지 남발을 금지하라.',
    ],
  },
  {
    id: 'brutalist_mono',
    label: '모노 브루탈리즘',
    summary: '고대비 흑백, 굵은 직각 보더, 단호한 위계',
    paletteHint: '#080808 + #F4F4F5 + #F5C542',
    compactRule: '둥근 모서리(rounded-xl 이상)와 부드러운 그림자를 버리고, 1~2px 직각 보더와 고대비 타이포만으로 힘 있게 구성하라.',
    fullstackRules: [
      '카드와 버튼은 0px~2px 직각에 가까운 모서리와 선명한 명도 대비(#080808 vs #F4F4F5)를 유지하라.',
      '강조 색상은 경고/핵심 CTA 1곳에만 강렬하게 찍어 시선 분산을 막아라.',
      '장식용 배경 블러·그라데이션 없이 레이아웃 격자선 자체를 시각적 개성으로 활용하라.',
    ],
  },
]

export const GUARD_OPTIONS: ReadonlyArray<GuardOption> = [
  {
    id: 'no_double_click',
    label: '광클 봉인',
    codes: ['CR-01', 'CR-05'],
    summary: '제출·결제 버튼 요청 중 disabled 잠금, 먹통/더미 버튼 금지',
    compactRule: '[CR-01/CR-05] 모든 폼 제출·결제·저장 버튼은 요청 중 즉시 disabled 잠금하고, 클릭해도 반응 없는 빈 버튼/데드 링크를 남기지 마라.',
    fullstackRules: [
      '모든 쓰기(POST/PUT/PATCH/DELETE) 버튼은 클릭 즉시 loading 상태로 잠그고(disabled + 중복 클릭 차단), 완료/에러 시에만 해제하라 (CR-01).',
      '동작하지 않는 onClick={() => {}} 데드 버튼, href="#" 더미 링크, NaN이 노출되는 계산 로직을 절대 남기지 마라 (CR-05).',
    ],
  },
  {
    id: 'no_billing_leak',
    label: '과금 · 키 유출 차단',
    codes: ['LK-01', 'LK-03', 'LK-08'],
    summary: '클라이언트 키 노출 금지, useEffect 무한 호출 차단, Rate Limit',
    compactRule: '[LK-01/LK-03/LK-08] 비밀 키/소스맵 프론트 노출 금지, useEffect 의존성 누락으로 인한 API 무한 호출 금지, 유료 API는 서버 프록시 뒤로 숨겨라.',
    fullstackRules: [
      '프론트엔드 번들에 API 시크릿 키, 관리자 토큰, 프로덕션 sourcemap이 포함되지 않도록 환경변수 접두사를 엄격히 분리하라 (LK-03).',
      'useEffect 의존성 배열에 매 렌더 새로 생기는 객체/함수를 넣어 동일 API가 무한/중복 호출되지 않게 하라 (LK-01).',
      'LLM·유료 외부 API 라우트는 반드시 인증 또는 Rate Limit 가드를 거쳐 호출되도록 구현하라 (LK-08).',
    ],
  },
  {
    id: 'rls_shield',
    label: 'DB · 권한 철벽',
    codes: ['LK-07', 'LK-09', 'LK-11'],
    summary: 'Supabase RLS 활성화, user_metadata 신뢰 금지, 액션·어드민 가드',
    compactRule: '[LK-07/LK-11] DB 테이블은 RLS를 기본 활성화하고 auth.uid()로 검증하라. user_metadata 권한 신뢰 및 무인증 Server Action/어드민 금지.',
    fullstackRules: [
      'Supabase 테이블 생성 SQL에는 반드시 ENABLE ROW LEVEL SECURITY와 SELECT/INSERT/UPDATE/DELETE 정책을 함께 작성하라 (LK-07).',
      '유저가 수정할 수 있는 user_metadata에서 role/plan을 읽지 말고 app_metadata 또는 서버 DB 테이블로 권한을 판별하라 (LK-07).',
      'Next.js "use server" 변경 액션이나 API/어드민 핸들러 첫 줄에는 항상 세션·소유권 검증을 배치하라 (LK-09/LK-11).',
    ],
  },
  {
    id: 'mobile_390',
    label: '모바일 390px 생존',
    codes: ['BN-01', 'BN-02', 'SL-03'],
    summary: '390px 가로 스크롤 0건, 44px 터치 영역, 한글 keep-all',
    compactRule: '[BN-01/BN-02] 390px 모바일에서 가로 스크롤(overflow-x)이 절대 생기지 않게 하고, 버튼 높이 44px+ 확보·첫 화면 가림 팝업을 금지하라.',
    fullstackRules: [
      '뷰포트 390px 기준 documentElement.scrollWidth <= innerWidth를 유지해 가로 스크롤 넘침을 0건으로 막아라 (BN-01).',
      '모바일에서 누르는 모든 버튼·링크·탭은 최소 44x44px(최소 36px 이상) 터치 타깃과 충분한 간격을 확보하라 (BN-01).',
      '접속 직후 화면을 가리는 강제 모달/뉴스레터 팝업을 띄우지 말고, 한국어 UI에는 word-break: keep-all과 tabular-nums를 적용하라 (BN-02).',
    ],
  },
  {
    id: 'anti_slop',
    label: 'AI 복붙 티 제거',
    codes: ['SL-01', 'SL-02', 'SL-04'],
    summary: '보라 그라데이션·이모지 배지·"혁신적 올인원" 상투 카피 금지',
    compactRule: '[SL-01~04] ✨🚀 이모지 배지, "혁신적 올인원 AI 솔루션" 같은 상투 카피, 과한 rounded-2xl 카드와 보라-청록 그라데이션을 전면 금지하라.',
    fullstackRules: [
      '"차세대", "혁신적인", "올인원", "강력한 기능", "지금 바로 경험하세요" 같은 뻔한 AI 홍보 문구를 쓰지 말고 구체적 기능/동작을 쉬운 한국어로 적으라.',
      '제목이나 뱃지 옆에 ✨, 🚀, 💡, 🔥 이모지를 기계적으로 붙이지 말고 필요한 곳엔 SVG 아이콘(lucide-react)이나 텍스트 라벨만 쓰라.',
      '모든 섹션을 똑같은 3열 둥근 카드(rounded-2xl + shadow)로 복붙하지 말고 정보 성격에 맞는 레이아웃을 선택하라.',
    ],
  },
  {
    id: 'error_resilience',
    label: '예외 · 경계값 방어',
    codes: ['CR-02', 'CR-04', 'BN-03'],
    summary: '초장문·특수문자 방어, 내부 에러 노출 금지, 타임아웃/재시도',
    compactRule: '[CR-02/CR-04] 긴 문자열·특수문자·빈 입력에서 앱이 뻗거나 NaN이 뜨지 않게 스키마 검증하고, 에러 화면에 서버 스택트레이스를 노출하지 마라.',
    fullstackRules: [
      '모든 폼과 API 경계에서 빈 값, 매우 긴 문자열, 비정상 숫자를 Zod/Pydantic으로 검증하고 필드별 안내 문구를 표시하라 (CR-02).',
      '에러 응답이나 UI 토스트에 DB 테이블명, 내부 파일 경로, 스택트레이스가 노출되지 않도록 안전한 사용자 메시지로 치환하라 (CR-04).',
      '외부 네트워크 요청 실패 시 무한 스피너로 멈추지 말고 타임아웃과 재시도 버튼을 제공하라 (BN-03).',
    ],
  },
  {
    id: 'seo_og_ready',
    label: '검색 · 공유 미리보기',
    codes: ['GR-01', 'GR-02'],
    summary: '카톡/X OG 썸네일, sitemap·robots, 가짜 200 에러 페이지 금지',
    compactRule: '[GR-01/GR-02] og:title·description·image(1200x630)와 sitemap.xml/robots.txt를 기본 생성하고, 없는 경로는 진짜 404 상태코드를 반환하라.',
    fullstackRules: [
      '카카오톡·디스코드·X 공유 시 깨지지 않도록 og:title, og:description, og:image, twitter:card를 실제 서비스 내용으로 설정하라 (GR-01).',
      '검색 크롤링을 허용할 공개 페이지용 sitemap.xml과 /admin 등을 막는 robots.txt를 프레임워크 표준 방식으로 제공하라 (GR-02).',
      '존재하지 않는 페이지가 200 OK 빈 화면(Soft 404)으로 응답하지 않도록 명확한 404 페이지와 상태코드를 반환하라 (GR-02).',
    ],
  },
  {
    id: 'perf_lightweight',
    label: '초경량 · 번들 다이어트',
    codes: ['LK-02', 'BN-03'],
    summary: 'WebP 이미지 경량화, 무거운 라이브러리·초기 백지 차단',
    compactRule: '[LK-02/BN-03] 수 MB짜리 비압축 PNG/영상 초기 로딩을 금지하고 WebP/AVIF + lazy loading으로 첫 화면을 가볍게 유지하라.',
    fullstackRules: [
      '고해상도 정적 이미지는 WebP/AVIF로 최적화하고 width/height를 명시해 레이아웃 밀림(CLS)을 막아라.',
      '단순 아이콘·유틸 몇 줄 쓰려고 거대한 UI/차트/모션 전체 번들을 통째로 넣지 말고 tree-shaking 가능한 경량 import만 사용하라.',
      '첫 화면 렌더링을 가로막는 동기 외부 스크립트나 과도한 폰트 파일 로드를 피하라.',
    ],
  },
  {
    id: 'safe_refactor',
    label: '기존 코드 보호',
    codes: ['DO_NOT_TOUCH'],
    summary: '기존 설정·DB·CI 파일 임의 삭제 금지, 확인 후 수정',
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
    summary: '초기 채팅창에 1번에 붙여넣기 딱 좋은 핵심 규칙 압축본',
  },
  {
    id: 'fullstack',
    label: '풀스택형 (AGENTS.md)',
    targetTools: 'Cursor · Claude Code · Antigravity',
    summary: '스택 규칙 + 보안 헤더 + 작업 완료 전 자가 점검 체크리스트 포함',
  },
]

export const TALISMAN_PRESETS: ReadonlyArray<TalismanPreset> = [
  {
    id: 'vibe_saas',
    label: '바이브코딩 SaaS 기본',
    description: 'Next.js + Supabase + 다크 칼각 + 핵심 6종 풀방어',
    config: {
      purpose: 'saas',
      stack: 'nextjs_supabase',
      mood: 'linear_dark',
      talismans: [
        'no_double_click',
        'no_billing_leak',
        'rls_shield',
        'mobile_390',
        'anti_slop',
        'error_resilience',
      ],
      format: 'fullstack',
    },
  },
  {
    id: 'ai_billing_shield',
    label: 'AI 요금폭탄 철벽',
    description: 'AI 툴 + 터미널 + 키 격리·무한호출·예외 방어 집중',
    config: {
      purpose: 'ai_tool',
      stack: 'nextjs_supabase',
      mood: 'terminal',
      talismans: ['no_billing_leak', 'no_double_click', 'rls_shield', 'error_resilience'],
      format: 'fullstack',
    },
  },
  {
    id: 'clean_landing',
    label: 'AI 티 0% 랜딩',
    description: '랜딩 + Vite + 토스식 클린 + 슬롭 제거·검색/공유·경량화',
    config: {
      purpose: 'landing',
      stack: 'vite_react',
      mood: 'toss_clean',
      talismans: ['anti_slop', 'mobile_390', 'seo_og_ready', 'perf_lightweight'],
      format: 'compact',
    },
  },
  {
    id: 'commerce_mvp',
    label: '결제 · 예약 · 구독 MVP',
    description: '결제 폼 + Next.js/Prisma + 중복결제·시크릿·예외 방어',
    config: {
      purpose: 'commerce',
      stack: 'nextjs_prisma',
      mood: 'toss_clean',
      talismans: ['no_double_click', 'no_billing_leak', 'rls_shield', 'mobile_390', 'error_resilience'],
      format: 'fullstack',
    },
  },
  {
    id: 'admin_dashboard',
    label: '어드민 · 내부 대시보드',
    description: '어드민 + Next.js/Prisma + 권한·광클·기존 코드 보호',
    config: {
      purpose: 'admin',
      stack: 'nextjs_prisma',
      mood: 'linear_dark',
      talismans: ['rls_shield', 'no_double_click', 'safe_refactor', 'error_resilience'],
      format: 'fullstack',
    },
  },
  {
    id: 'community_app',
    label: '커뮤니티 · 게시판 MVP',
    description: '커뮤니티 + Supabase + RLS·XSS·모바일·공유 미리보기',
    config: {
      purpose: 'community',
      stack: 'nextjs_supabase',
      mood: 'warm_natural',
      talismans: ['rls_shield', 'no_double_click', 'mobile_390', 'seo_og_ready'],
      format: 'fullstack',
    },
  },
  {
    id: 'hackathon_24h',
    label: '해커톤 24h 초고속',
    description: 'Lovable/Bolt/v0 채팅창 바로 붙여넣기용 초고속 압축형',
    config: {
      purpose: 'saas',
      stack: 'lovable_bolt',
      mood: 'toss_clean',
      talismans: ['no_double_click', 'mobile_390', 'error_resilience'],
      format: 'compact',
    },
  },
  {
    id: 'safe_surgery',
    label: '기존 코드 수술용 안전',
    description: '기존 설정·자산 임의 삭제 금지 + 과금·권한 방어',
    config: {
      purpose: 'saas',
      stack: 'auto_any',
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
