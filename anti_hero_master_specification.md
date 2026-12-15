# Anti-Hero (안티히어로) — Master Product & Engineering Specification

> **For AI Coding Agent (Google Antigravity):**
> 이 문서는 **Anti-Hero** v1 MVP를 처음부터 끝까지 구현하기 위한 단일 진실 공급원(Single Source of Truth)입니다. 아래 명시된 **안전장치(Safety Guardrails), 12대 원패스 검수 항목, Non-LLM 90% / LLM 10% 아키텍처, 마스코트 톤앤매너**를 하나도 누락하지 않고 구현해야 합니다.

---

## 1. 프로젝트 개요 및 핵심 정체성

- **서비스명:** Anti-Hero (안티히어로)
- **한 줄 정의:** 바이브코더·1인 개발자가 배포 버튼 누르기 직전 URL 하나만 넣으면, 15~20초 만에 **진상 유저 파괴 테스트(CRASH) · 요금/시크릿 누수(LEAK) · 3초 이탈(BOUNCE) · AI 티 진단(SLOP)**을 원패스로 돌리고, 코딩 에이전트에 바로 복붙할 수정 프롬프트를 뽑아주는 **출시 생존 검문소 SaaS**.
- **핵심 철학 (90% Non-LLM + 10% LLM):**
  - **90% 결정론적 코드 엔진:** `Playwright` 무균 브라우저 + Python 룰 엔진으로 100% 팩트 기반 판정 수행 (LLM API 비용 최소화, 운영비 0원 지향).
  - **10% LLM 투입:** 최종 확정된 판정 팩트 JSON만 LLM에 딱 1회 넘겨 마스코트 촌철살인 브리핑과 AI 코딩 에이전트용 패치 프롬프트만 생성.
  - **무해한 가상 검증:** 실제 외부 서버에 스팸·공격 트래픽을 보내지 않고, 브라우저 문턱(`page.route`)에서 모든 쓰기 요청을 가로채 차단하면서 프론트/네트워크 결함만 안전하게 포착.

---

## 2. 브랜드 · 마스코트 · 톤앤매너

- **마스코트:** **코리안 안티히어로 꼬마 저승사자**
  - 무광 블랙의 단순하고 둥근 3D 피규어 형태 (서양식 망토·박쥐 날개·복잡한 공구 배제, 추후 3D·굿즈/BM 확장 최적화).
  - 삐딱하게 눌러쓴 전통 검은 갓 + 한쪽 눈을 가린 노란 부적(빨간 세로 글씨 **`404`** 및 전통 문양) + 시니컬하게 빛나는 외눈 + 작은 송곳니.
  - *에셋 위치:* `frontend/public/mascot/antihero-404.png` (투명 배경 PNG 사용).
- **페르소나 & 말투:** 욕하면서 살려주는 삐딱한 저승사자. 과장된 친절 금지, 짧고 뼈 때리는 팩트 중심 반말/시니컬 톤.
- **리포트 컨셉:** **살생부(Death Note / Survival Verdict)** — X(트위터)·디스콰이엇 등에 바로 캡처해 공유하고 싶어지는 결과 카드.

---

## 3. 필수 안전장치 및 어뷰징 방어 (MANDATORY)

**이 섹션의 모든 항목은 예외 없이 백엔드 최앞단에 구현되어야 합니다.**

### 3.1. 0.01초 도메인 컷오프 (이스터에그 게이트 + SSRF 방어)
Playwright 브라우저를 띄우기 **전** URL 파싱 단계에서 즉시 차단하고, 딱딱한 에러 대신 마스코트 대사를 반환합니다.
- **사설/내부 IP 차단 (SSRF 방어):** `localhost`, `127.0.0.1`, `0.0.0.0`, `10.x.x.x`, `172.16-31.x.x`, `192.168.x.x`, `169.254.x.x` (DNS 조회 후 최종 IP까지 검증 필수).
  - *마스코트 대사:* `"네 컴퓨터 안방 주소잖아. 거길 뚫으려면 웹 말고 내 로컬 MCP를 꽂아."`
- **정부·공공·금융 도메인 차단:** `.go.kr`, `.gov`, 주요 은행/증권 도메인.
  - *마스코트 대사:* `"나 안티히어로지 범죄자는 아니야. 잡혀갈 데는 안 건드려."`
- **거대 빅테크·포털 차단:** `naver.com`, `google.com`, `youtube.com`, `kakao.com`, `coupang.com`, `instagram.com`, `facebook.com`, `apple.com`, `amazon.com`, `github.com` 등.
  - *마스코트 대사:* `"거긴 시니어 엔지니어 수천 명이 지키고 있는데 나보고 거길 털라고? 쫄아서 안 가는 게 아니라 시간 낭비라 안 가는 거야. 네가 만든 사이트 URL이나 가져와."`

### 3.2. 쓰기 요청 브라우저 문턱 차단 (`page.route` 인터셉트)
- 스캔 중 광클(`CR-01`)이나 입력 폭탄(`CR-02`)을 실행할 때, 브라우저 밖으로 나가려는 **모든 쓰기 요청(`POST`, `PUT`, `DELETE`, `PATCH`)** 및 **외부 결제 도메인(`toss`, `stripe`, `portone`, `iamport`, `paypal`)** 요청은 `page.route`에서 즉시 가로채 기록만 남기고 `route.abort()`로 차단합니다.
- 상대방 서버 DB에 쓰레기 데이터가 쌓이거나 결제가 실행되는 사고를 원천 봉쇄합니다.

### 3.3. 무료/저가 서버 생존 규칙 (3중 방패)
1. **30분 결과 캐싱:** 정규화된 동일 URL은 30분간 메모리/SQLite에 캐싱하여 중복 브라우저 실행 차단.
2. **동시성 및 횟수 제한:** 백엔드 워커에 `asyncio.Semaphore(2)` 적용 (2 vCPU 서버 다운 방지) + IP당 일일 무료 스캔 횟수 제한 (예: 5회/일).
3. **하드 리밋:** 스캔 1회당 **최대 15초 타임아웃**, 네트워크 누적 다운로드 **15MB 상한** 초과 시 즉시 중단 후 수집된 데이터만으로 리포트 생성.

---

## 4. 원패스(One-Pass) 4대 모듈 × 12대 킬러 검수 스펙 (v1 MVP)

Playwright 시크릿 컨텍스트 **1회 접속**으로 데스크톱(`1440×900`) → 모바일(`390×844`) 순으로 스캔하며 아래 12개 항목을 100% 코드로 판정합니다.

| 모듈 | 코드 | 검수 항목 | 결정론적 판정 기준 (Playwright + Python) | 등급 반영 |
| :--- | :--- | :--- | :--- | :--- |
| **1. CRASH**<br>*(진상 파괴)* | **CR-01** | **광클 중복 발사** | 주요 CTA/제출 버튼을 `150ms` 간격 5회 클릭. `page.route`로 쓰기 요청(`POST/PUT/DELETE/PATCH`)을 전부 차단하면서 **동일 엔드포인트 발사 시도가 2회 이상 포착되면 적발** | 생존 직결 (치명) |
| | **CR-02** | **입력 폭탄 & 런타임 에러** | 보이는 `input`/`textarea`에 공백 300자·이모지·5,000자 장문 주입 시 `console.error` 또는 `pageerror`(Unhandled Exception) 발생 여부 검출 | 생존 직결 (치명) |
| | **CR-03** | **유령 에셋 & 공유 카드 파손** | 페이지 내 `400+` 깨진 이미지·링크 검출 + `og:title`/`og:image` 누락 및 `og:image` URL 실제 응답 실패 확인 | 생존 직결 (치명) |
| **2. LEAK**<br>*(요금·노출)* | **LK-01** | **API 중복 호출 누수** | 초기 로드 5초 내 동일 API URL이 3회 이상 반복 호출됨(`useEffect` 루프 등) → **일 방문자 1,000명 기준 초과 호출량 산출** | 요금 경고 |
| | **LK-02** | **비만 에셋 트래픽 폭탄** | 단일 이미지 `1.5MB` 초과 또는 첫 화면 총 전송량 `8MB` 초과 → **방문자 1,000명당 예상 트래픽(GB) 낭비 산출** | 요금 경고 |
| | **LK-03** | **시크릿·소스맵 노출** | 로드된 JS 번들 텍스트에서 API 키 정규식(`sk-`, `AIza`, `service_role`, `ghp_` 등) 매칭 또는 `.js.map` 공개 접근(`200 OK`) 적발 | 생존 직결 (치명) |
| **3. BOUNCE**<br>*(3초 이탈)* | **BN-01** | **모바일(`390px`) 넘침·잘림** | `scrollWidth > innerWidth` 가로 스크롤 발생, 핵심 CTA 버튼 뷰포트 이탈, 터치 영역 `44×44px` 미달 검출 | 이탈 경고 |
| | **BN-02** | **첫 화면 팝업 길막** | 진입 2초 내 `position: fixed` 모달·배너가 뷰포트 면적의 `40%` 이상을 가리는지 계산 | 이탈 경고 |
| | **BN-03** | **3G 저속망 백지 지옥** | Slow 3G 에뮬레이션에서 FCP `4초` 이상 지연 및 로딩 UI/스켈레톤 없이 빈 화면 노출 여부 측정 | 이탈 경고 |
| **4. SLOP**<br>*(AI 티 지수)* | **SL-01** | **과잉 굴곡 & 박스 중첩** | `border-radius >= 16px` 남발 비율 및 카드 컨테이너 3중 이상 중첩 구조 카운트 | 별도 지수 (`0~100%`) |
| | **SL-02** | **AI 클리셰 장식 밀도** | `✨`·`🚀` 이모지 알약 뱃지 및 전형적 보라·인디고 그라데이션 과다 사용 비율 계산 | 별도 지수 (`0~100%`) |
| | **SL-03** | **한글·숫자 타이포 누락** | 한글 텍스트의 `word-break: keep-all` 미적용률 및 숫자 지표의 `tabular-nums` 누락 체크 | 별도 지수 (`0~100%`) |

> **증거 캡처 필수:** `CR-01/02`, `BN-01/02` 등 시각적 결함이 터진 순간의 스크린샷(Base64 또는 임시 정적 파일)을 자동 저장하여 리포트에 첨부합니다.

---

## 5. 판정 등급 체계 및 Hero 턴 (LLM 10%)

### 5.1. 결정론적 생존 등급 (`grader.py`)
- **`DOA` (출시 즉시 사망):** `CR-01`, `CR-02`, `CR-03`, `LK-03` 중 치명 결함 1건 이상 적발.
  - *기본 멘트:* `"이대로 열면 10분 만에 저승행이야. 404 부적 붙이고 간다."`
- **`BLEEDING` (수명 단축):** 치명 결함은 없으나 요금 누수(`LK-01/02`) 또는 모바일 이탈(`BN-01~03`) 결함 존재.
  - *기본 멘트:* `"죽진 않는데 네 통장이랑 유저가 먼저 말라죽겠네."`
- **`SPARED` (생존 유예):** `CRASH`, `LEAK`, `BOUNCE` 주요 결함 통과.
  - *기본 멘트:* `"오늘은 살려둔다. 배포 버튼 눌러."` (+ 공유용 생존 배지 발급).
- **AI Slop Meter (`0~100%`):** 디자인 취향 논쟁을 피하기 위해 생존 등급과 완전히 분리하여 하단 별도 게이지로만 표기.

### 5.2. Hero 턴: LLM 브리핑 & 원샷 수술 프롬프트 (`hero_patch.py`)
- LLM에는 원시 HTML이나 소스코드가 아닌 **12대 항목 판정 JSON만 전달**합니다.
- **출력 1:** 저승사자 톤의 3줄 핵심 팩폭 요약.
- **출력 2:** `[AI 코딩 에이전트 수정 지시서]` — 발견된 깨진 CSS 셀렉터, 중복 호출 API 경로, 모바일 넘침 요소, 누락된 OG/타이포 속성을 우선순위대로 정리해 **Cursor · Antigravity · Claude Code에 그대로 복붙하면 한 방에 고쳐지는 프롬프트** 제공.
- *(Fallback 필수)* LLM API 키가 없거나 호출 실패 시에도 100% 동작하도록 템플릿 기반 기본 브리핑/프롬프트 생성기 내장.

---

## 6. 기술 스택 및 프로젝트 폴더 구조

- **Backend:** Python 3.11+, `FastAPI`, `Playwright` (Chromium async), `Pydantic`
- **Frontend:** `React` + `Vite` + `TypeScript` + `Tailwind CSS` (다크모드 기본, 무광 블랙 + 부적 옐로우 `#F5C542` + 404 레드 `#E63946` 포인트)
- **Built-in Demo Sandbox:** URL이 없는 첫 방문자를 위해 **일부러 버그·광클 중복요청·모바일 깨짐·API 중복호출·AI 티를 심어둔 내장 데모 페이지(`/demo-target`)**를 함께 제공하여 1클릭 체험 가능하게 구성.

```text
anti-hero/
├── backend/
│   ├── main.py                  # FastAPI 앱, CORS, /api/scan, /demo-target
│   ├── guards/
│   │   ├── domain_guard.py      # SSRF IP 검증 + 빅테크/정부/로컬 이스터에그 컷오프
│   │   └── rate_cache.py        # 30분 URL 캐시 + IP 일일 제한 + Semaphore(2)
│   ├── engine/
│   │   ├── browser_runner.py    # Playwright 원패스 컨텍스트, 15s/15MB 제한, page.route 차단
│   │   ├── mod_crash.py         # CR-01, CR-02, CR-03
│   │   ├── mod_leak.py          # LK-01, LK-02, LK-03
│   │   ├── mod_bounce.py        # BN-01, BN-02, BN-03
│   │   ├── mod_slop.py          # SL-01, SL-02, SL-03
│   │   └── grader.py            # DOA / BLEEDING / SPARED + AI Slop % 산출
│   └── reporter/
│       └── hero_patch.py        # LLM 10% 브리핑 + 복붙용 에이전트 수정 프롬프트 (Fallback 포함)
└── frontend/
    ├── public/mascot/           # antihero-404.png 배치
    └── src/
        ├── App.tsx              # URL 입력 + [허술한 데모 앱 부숴보기] 1클릭 버튼
        ├── components/
        │   ├── ScanStage.tsx    # 스캔 중 꼬마 저승사자 애니메이션 & 실시간 진행 로그
        │   ├── VerdictCard.tsx  # 살생부 등급 카드 (DOA/BLEEDING/SPARED) + 공유/저장
        │   ├── ModuleTabs.tsx   # CRASH / LEAK / BOUNCE / SLOP 4탭 상세 & 증거 스크린샷
        │   └── PatchPrompt.tsx  # 원샷 에이전트 수정 프롬프트 원클릭 복사 박스
        └── types/scan.ts        # 백엔드 응답 JSON 타입 정의
```

---

## 7. 핵심 API 응답 JSON 스키마 (`POST /api/scan`)

```json
{
  "status": "completed", // "completed" | "blocked_easter_egg" | "rate_limited"
  "easter_egg_message": null,
  "target_url": "https://example.com",
  "scanned_at": "2026-12-14T22:00:00Z",
  "cached": false,
  "verdict": {
    "grade": "DOA", // "DOA" | "BLEEDING" | "SPARED"
    "headline": "이대로 열면 10분 만에 저승행이야. 404 부적 붙이고 간다.",
    "slop_score": 68,
    "estimated_waste_per_1k_visitors": {
      "extra_api_calls": 4000,
      "wasted_bandwidth_gb": 12.4
    }
  },
  "modules": {
    "crash": [ { "code": "CR-01", "passed": false, "severity": "critical", "title": "...", "detail": "...", "evidence_selector": "button.submit", "screenshot_b64": "..." } ],
    "leak": [],
    "bounce": [],
    "slop": []
  },
  "hero_turn": {
    "briefing_lines": ["...", "...", "..."],
    "agent_fix_prompt": "다음 4가지 문제를 우선순위대로 수정해줘..."
  }
}
```

---

## 8. 향후 확장 로드맵 (v1 구현 시 확장성만 열어둘 것)

- **v1 (현재 구현 목표):** URL 입력 원패스 웹 스캐너 MVP (12대 검수 + 살생부 리포트 + 내장 데모 샌드박스).
- **v2 (로컬 MCP 서버):** v1의 4대 검수 엔진을 그대로 로컬 MCP 서버로 래핑하여, 개발자의 `localhost`를 코딩 에이전트가 자동 검수·자가 수정하는 루프 제공 (Pro 유료화 포인트).
- **v3 (딥 엔진):** GitHub 저장소 `Tree-sitter` AST 기반 1차 보안 우회(IDOR, Race Condition, RLS 등) 가상 시뮬레이션 및 시각적 3초 시선 히트맵 추가.