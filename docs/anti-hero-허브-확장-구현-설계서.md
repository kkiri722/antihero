# Anti-Hero v2.3: 「비기닝 부적 조합기 & 사공사자 무기고」 구현 설계서

> **문서 목적:** 단발성 출시 검문소였던 Anti-Hero(v2.2)를 바이브코더가 **프로젝트 시작 → 개발 중 → 배포 직전** 전 과정에서 반복 방문하는 **3축 출시 허브**로 확장하기 위한 프론트엔드·데이터·자동화 구현 명세서입니다. **핵심 원칙:** 추가 서버비·LLM 런타임 비용 **\$0** (100% 클라이언트 정적 조합 + 주간 반자동 PR 큐레이션), 기존 `backend/` 및 검문소 v2.2 로직 무침해.

---

## 1. 전체 서비스 아키텍처 & 3축 순환 루프

기존 Anti-Hero 웹앱(`frontend/src/`) 상단 네비게이션을 **3개 핵심 탭**으로 확장하여, 유저가 사이트를 만들 때마다 자연스럽게 순환하도록 설계합니다.

```text
[1. 비기닝 부적 (Start)]          [2. 사공사자 무기고 (Build)]         [3. 15초 검문소 (Ship)]
 새 프로젝트 시작 / 기능 추가  ──▶  AI 티 벗기는 오픈소스 부품 장착  ──▶  배포 직전 URL/GitHub 실측 검문
 (4축 조합기 + 국밥 프리셋 5종)     (GitHub 링크 + AI 도입 프롬프트)     (결함 적발 시 무기고·부적 역연결)
```

* **스택 유지:** React 19 + TypeScript + Vite 6 + Tailwind CSS 4 (기존과 동일)
* **브랜드 톤:** 무광 블랙(`#0B0C10`), 표면(`#12151C`), 보더(`#242A38`), 부적 옐로우(`#F5C542`), 404 레드(`#E63946`), 사공사자(404사자) 반말 팩폭 페르소나 유지.

---

## 2. 기능 1 상세 설계: 「비기닝 부적 조합기 (Beginning Talisman Builder)」

유저가 복잡한 설정 파일(`.cursorrules`, `AGENTS.md`)을 직접 관리하지 않고, **앞에 부적 프롬프트를 붙여넣은 뒤 만들고 싶은 내용을 이어 적기만 하면** AI 에이전트가 실서비스 기준을 지켜 코드를 짜도록 유도하는 모듈형 프롬프트 컴파일러입니다.

### 2.1. 화면 레이아웃 (데스크톱 2분할 / 모바일 상하 스택)

* **상단 바:** 사공사자 미니 마스코트(`basic.webp`) + 한 줄 대사 (*"대충 만들어서 나 야근시키지 말고, 이 부적부터 앞에 붙이고 시켜."*) + **원클릭 국밥 프리셋 5종** 버튼 행.
* **좌측 패널 (조합 컨트롤러):** 4개 축의 칩(Chip) 선택 UI.
* **우측 패널 (실시간 부적 미리보기 — Sticky):**
  * 선택된 조합에 따라 실시간으로 컴파일되는 마크다운 프롬프트 미리보기
  * 선택 사항: `[만들고 싶은 서비스/기능 미리 적기]` 텍스트박스 (입력 시 프롬프트 맨 아래 `> [요청 사항]`에 자동 합체)
  * 하단 고정 CTA: **`[📋 부적 프롬프트 복사]`** (클릭 시 `tuk.webp` / `404.webp` 토스트 피드백) + **`[📄 AGENTS.md 파일로 저장]`** 보조 버튼.

### 2.2. 4개 조합 축 & 옵션 정의

#### 축 1. 서비스 목적 (`purpose` — 단일 선택)

| ID | 라벨 | 프롬프트 주입 핵심 규칙 |
| :--- | :--- | :--- |
| `saas` | SaaS · 웹앱 | 인증·소유권 검증, 로딩/에러/빈 상태 UI 필수, 대시보드 정보 위계 |
| `landing` | 랜딩 · 소개 | 3초 내 핵심 가치 전달, 모바일 첫 화면 CTA 노출, OG 메타태그 필수 |
| `ai_tool` | AI 툴 · 챗봇 | API 키 서버 격리, 스트리밍/로딩 피드백, 호출 제한(Rate Limit) 기본 적용 |
| `commerce` | 결제 · 예약 · 폼 | 제출/결제 버튼 중복 클릭 원천 차단, 필수 약관 동의 폼, 입력값 검증 |
| `admin` | 어드민 · 내부 툴 | 표/필터 가독성, `tabular-nums` 정렬, 파괴적 작업(삭제) 2차 확인 모달 |

#### 축 2. AI 티 벗기기 무드 스킨 (`mood` — 단일 선택)

| ID | 라벨 | 핵심 CSS/디자인 제약 (Anti-Hero `SL-01~05` 기준 반영) |
| :--- | :--- | :--- |
| `toss_clean` | 토스식 클린 화이트 | 밝은 여백, 1포인트 컬러, 카드 중첩 최대 1단계, 굵은 타이포 위계 |
| `linear_dark` | Linear식 칼각 다크 | `#0B0D10` 배경, `1px` 미세 보더, 보라 그라데이션·네온 글로우 금지 |
| `editorial` | 에디토리얼 매거진 | 세리프/산세리프 대비, 비대칭 그리드, 뻔한 3열 아이콘 카드 금지 |
| `terminal` | 미니멀 터미널 | 모노스페이스 포인트, 높은 정보 밀도, 장식 애니메이션 절제 |
| `warm_natural` | 따뜻한 내추럴 | 미색 배경(`#FAF8F5`), 낮은 채도, 과한 그림자(`shadow-xl`) 제거 |

#### 축 3. 사공사자 방어 부적 (`talismans` — 복수 선택 ON/OFF)

| ID | 부적 이름 | 연동되는 v2.2 검문 코드 | 핵심 방어 지시 |
| :--- | :--- | :--- | :--- |
| `no_double_click` | 광클 봉인 부적 | `CR-01`, `CR-05` | 모든 제출/결제 버튼 요청 중 `disabled` 잠금, 데드 버튼 금지 |
| `no_billing_leak` | 과금 폭탄 차단 부적 | `LK-01`, `LK-03`, `LK-08` | API 키 클라이언트 노출 금지, `useEffect` 무한 호출 차단, 서버 프록시 강제 |
| `rls_shield` | DB 철벽 부적 | `LK-07`, `LK-11` | Supabase RLS 활성화, `user_metadata` 권한 신뢰 금지, `auth.uid()` 소유권 검증 |
| `mobile_390` | 모바일 390px 생존 부적 | `BN-01`, `BN-02`, `SL-03` | 390px 가로 스크롤 금지, 최소 터치 영역 `44px`, 한글 `keep-all`, `tabular-nums` |
| `anti_slop` | AI 슬롭 퇴마 부적 | `SL-01`, `SL-02`, `SL-04` | 과잉 `rounded-2xl`·보라 그라데이션·`✨🚀` 이모지 배지·"혁신적 올인원" 상투 카피 금지 |
| `safe_refactor` | 보호 자산 수호 부적 | `DO_NOT_TOUCH` | 기존 설정/모델/CI 파일 임의 삭제 금지, 미사용 파일은 삭제 대신 격리 안내 |

#### 축 4. AI 툴 출력 포맷 (`format` — 단일 선택)

* `compact` (**Lovable / Bolt / v0용 압축형**): 20\~25줄 핵심 규칙 중심 (초기 채팅창 1회 입력 최적화)
* `fullstack` (**Cursor / Claude Code / Antigravity용 풀스택형**): 파일 구조 확인, 보안 헤더(`vercel.json`/`next.config`), 작업 완료 전 자가 점검 체크리스트 포함

### 2.3. 원클릭 국밥 프리셋 5종 (`PRESETS`)

1. **🔥 바이브코딩 SaaS 국밥 세트:** `saas` + `linear_dark` + `[no_double_click, no_billing_leak, rls_shield, mobile_390, anti_slop]` + `fullstack`
2. **💸 AI 요금폭탄 철벽 세트:** `ai_tool` + `terminal` + `[no_billing_leak, no_double_click, rls_shield]` + `fullstack`
3. **✨ AI 티 0% 랜딩 세트:** `landing` + `toss_clean` + `[anti_slop, mobile_390]` + `compact`
4. **⚡ 해커톤 24시간 생존 세트:** `saas` + `toss_clean` + `[no_double_click, mobile_390]` + `compact`
5. **🛠️ 기존 코드 수술용 안전 세트:** `saas` + `linear_dark` + `[safe_refactor, no_billing_leak, rls_shield]` + `fullstack`

---

## 3. 기능 2 상세 설계: 「사공사자 무기고 (Open-Source Armory)」

기본 세팅만으로 부족할 때, 바이브코더가 유튜브나 공식 문서를 뒤지지 않고 **검증된 오픈소스를 고른 뒤 '도입 프롬프트'를 복사해 내 AI 에이전트에 바로 먹이는 큐레이션 탭**입니다.

### 3.1. 카테고리 분류 (초기 5개 탭)

1. **UI · 컴포넌트 (`ui`)**: AI 기본 Tailwind 티를 벗기는 헤드리스/디자인 컴포넌트 (예: shadcn/ui, Magic UI, Aceternity 대안 등)
2. **모션 · 인터랙션 (`motion`)**: 과하지 않고 세련된 마이크로 인터랙션·스크롤·셰이더 (예: Motion/Framer, Lenis, AutoAnimate)
3. **아이콘 · 타이포 (`visual`)**: 뻔한 이모지 대신 쓰는 아이콘·한글 폰트·차트 (예: Lucide, Tabler, Pretendard, Tremor)
4. **보안 · 성능 (`guard`)**: 과금·크래시·이미지 용량을 막아주는 경량 유틸 (예: Upstash Ratelimit, Zod, Sharp/Squoosh)
5. **출시 · SEO (`launch`)**: OG 이미지 생성, 사이트맵, 분석 도구 (예: `@vercel/og`, Plausible/Umami)

### 3.2. 무기고 아이템 카드 UI & 데이터 스키마 (`armory.json`)

각 카드는 **① 이름 + 라이선스/스택 배지 → ② 사공사자 1줄 평("어떤 AI 티/결함을 없애주나") → ③ GitHub 링크 + `[🤖 AI 도입 프롬프트 복사]` 버튼**으로 구성합니다.

```ts
// frontend/src/types/hub.ts
export type ArmoryCategory = 'ui' | 'motion' | 'visual' | 'guard' | 'launch';

export interface ArmoryItem {
  id: string;                      // 예: "auto-animate"
  name: string;                    // 예: "FormKit AutoAnimate"
  category: ArmoryCategory;
  githubUrl: string;               // "https://github.com/formkit/auto-animate"
  license: 'MIT' | 'Apache-2.0' | 'ISC' | 'BSD-3';
  stacks: string[];                // ["React", "Next.js", "Vite"]
  solvesDefects: string[];         // 기존 검문소 코드 매핑 예: ["SL-01", "SL-05"]
  sagongComment: string;           // 사공사자 톤 1줄 요약
  whenToUse: string;               // 추천 상황 1줄
  installCmd: string;              // "npm install @formkit/auto-animate"
  agentPrompt: string;             // Cursor/Antigravity에 바로 복붙할 도입 지시서
  addedAt: string;                 // "2026-12-17" (NEW 배지 표기용)
  featured?: boolean;
}
```

### 3.3. 기존 15초 검문소 리포트와의 역연결 (시너지)

* 기존 `VerdictCard` / 결함 상세 카드에서 `SL-01~05`(AI 티), `LK-02`(비만 에셋), `LK-06`(보안 헤더) 등이 실패로 뜨면, `armory.json`의 `solvesDefects`와 매칭되는 오픈소스 카드 1\~2개를 **`[🛠️ 사공사자 무기고 추천 부품 보기 →]`** 링크로 자동 노출합니다.

---

## 4. 주간 AI 에이전트 반자동 갱신 파이프라인 (운영비 \~\$0)

AI가 검증 없이 사이트에 바로 글을 올리면 품질이 떨어지므로, **「95% 에이전트 자동 수집·가공 + 5% 사장님 GitHub PR 원클릭 승인」** 구조로 설계합니다.

```text
[매주 월요일 09:00 KST — GitHub Actions Cron]
   │
   ▼
1. scripts/curate_armory.py 실행
   ├─ GitHub Search/Trending API로 최근 30일 스타 급상승 + MIT/Apache-2.0 레포 10개 수집
   ├─ 기존 frontend/src/data/armory.json에 이미 있는 레포 중복 제거
   └─ 각 레포의 README 상단(최대 3,000자)만 경량 LLM(Gemini Flash)에 1회 전달
         ↓
   [출력] ArmoryItem JSON 스키마 (사공사자 톤 1줄 평 + 실전 agentPrompt 자동 생성)
   │
   ▼
2. 자동 브랜치 생성 (chore/armory-weekly-YYYYMMDD) & GitHub PR 오픈
   │
   ▼
3. 사장님 5분 검수 (GitHub 모바일/웹에서 괜찮은 2~3개만 남기고 Merge 클릭)
   │
   ▼
4. 자동 배포 완료 → 웹사이트 무기고에 'NEW' 배지로 즉시 반영
```

---

## 5. 프론트엔드 폴더 구조 (기존 v2.2 구조 확장)

기존 검문소 코드를 건드리지 않고, `hub/` 모듈만 깔끔하게 추가합니다.

```text
frontend/src/
├── App.tsx                          # 상단 3탭 네비게이션 (검문소 | 비기닝 부적 | 무기고)
├── types/
│   ├── scan.ts                      # (기존) v2.2 스캔 타입
│   └── hub.ts                       # (신규) TalismanConfig, ArmoryItem 타입
├── data/
│   ├── talismanRules.ts             # (신규) 4개 축 규칙 데이터 + 국밥 프리셋 5종
│   └── armory.json                  # (신규) 오픈소스 무기고 정적 데이터 (주간 PR 갱신 대상)
├── utils/
│   └── compileTalismanPrompt.ts     # (신규) 선택된 4축 조합 → 마크다운 프롬프트 순수 조립 함수
└── components/
    ├── hub/
    │   ├── TalismanBuilder.tsx      # (신규) 비기닝 부적 조합기 메인 화면
    │   ├── PresetBar.tsx            # (신규) 국밥 프리셋 5종 원클릭 바
    │   ├── PromptPreviewPane.tsx    # (신규) 실시간 프롬프트 미리보기 + 요청사항 입력 + 복사
    │   ├── ArmoryView.tsx           # (신규) 사공사자 무기고 필터·검색·카드 그리드
    │   └── ArmoryCard.tsx           # (신규) 개별 오픈소스 카드 + AI 도입 프롬프트 복사
    └── ...                          # (기존) ScanStage, VerdictCard, PatchPrompt 등
```

---

## 6. 1인 개발 1주 구현 체크리스트 (MVP 스코프)

* **Day 1\~2 (비기닝 부적 코어):** `talismanRules.ts` 작성, `compileTalismanPrompt.ts` 순수 함수 구현, `TalismanBuilder.tsx` 2분할 UI 및 원클릭 복사·`AGENTS.md` 다운로드 연결.
* **Day 3\~4 (사공사자 무기고 초기 구축):** 초기 엄선 오픈소스 15\~20종으로 `armory.json` 시드 데이터 작성, `ArmoryView.tsx` 카테고리 필터·검색·도입 프롬프트 복사 구현.
* **Day 5 (기존 검문소 통합):** `App.tsx` 상단 3탭 네비게이션 연결, 기존 리포트 결함 코드(`solvesDefects`) ↔ 무기고 추천 링크 연동.
* **Day 6\~7 (자동화 & QA):** `scripts/curate_armory.py` 및 `.github/workflows/weekly_armory.yml` 주간 PR 자동화 세팅, 모바일 390px 레이아웃 및 복사 기능 최종 점검.