# Anti-Hero (안티히어로) — Google Stitch UI 프롬프트 팩

이 문서는 **Anti-Hero v1 MVP** 프론트엔드를 Google Stitch에서 **AI 티(AI Slop) 없이** 시안 뽑기 위한 복붙용 프롬프트 모음입니다.

## 사용 순서 (권장 워크플로우)

1. [stitch.withgoogle.com](https://stitch.withgoogle.com)에서 새 프로젝트(**Web / Desktop 1440px**)를 생성합니다.
2. 마스코트 이미지([c9b2d7f7-a57f-417e-865e-96c8f5691753.webp](./c9b2d7f7-a57f-417e-865e-96c8f5691753.webp))를 참고 이미지로 첨부한 뒤, **Prompt 1**을 먼저 입력해 **Design DNA + 랜딩/URL 입력 화면**을 고정합니다.
3. **같은 Stitch 프로젝트 안에서** 이어서 **Prompt 2(스캔 진행)**, **Prompt 3(살생부 리포트)**, **Prompt 4(모바일 390px)**를 차례로 생성하면 디자인 토큰과 톤이 일관되게 유지됩니다.
4. 시안이 마음에 들면:
   - **Stitch MCP**로 연결해 *"Stitch 프로젝트에서 Anti-Hero 화면과 디자인 토큰 가져와서 `frontend/` 구현해줘"* 라고 지시하거나,
   - Stitch에서 Export한 **HTML / `DESIGN.md` / 스크린샷 이미지**를 이 폴더(`c:\Users\PC\Desktop\antihero\`)에 넣어주시면 그대로 React + Tailwind로 조립합니다.

---

## Prompt 1 — Design DNA + Screen 1: 랜딩 & URL 검문소 (`App.tsx`)

> **팁:** Stitch에 `c9b2d7f7-a57f-417e-865e-96c8f5691753.webp` 마스코트 이미지를 함께 첨부하세요.

```text
Design a desktop web app screen (1440x900) for "ANTI-HERO (안티히어로)", a pre-launch survival checkpoint SaaS for solo developers and vibe-coders.

AESTHETIC & DESIGN DNA (CRITICAL):
- Aesthetic Direction: Swiss editorial brutalism meets Korean forensic security terminal and traditional Korean talisman (부적) poster typography. Ultra-crisp, tactile, opinionated, non-generic developer tool.
- Strict Color Palette:
  - Matte obsidian background: #09090B
  - Elevated matte surface: #111114
  - Hairline borders: 1px solid #232329 (no thick drop shadows)
  - Primary text: #F4F4F5, Secondary text: #A1A1AA, Muted metadata: #71717A
  - Talisman Yellow (Primary CTA & active highlights): #F5C542
  - Stamp Red (DOA stamp, critical errors, 404 ink): #E63946
  - Spared Sage/Green (passed indicators only, used sparingly): #4ADE80
- STRICT ANTI-AI-SLOP NEGATIVE CONSTRAINTS:
  - ZERO purple, indigo, or neon cyan-to-magenta gradients.
  - ZERO glassmorphism, blurred glowing orbs, or floating 3D blobs.
  - ZERO nested rounded cards (border-radius strictly 0px to 4px max — sharp architectural edges).
  - ZERO sparkle (✨) or rocket (🚀) emoji pills.
  - All numbers, timers, and KPIs use monospace tabular-nums; Korean copy uses crisp word-break: keep-all.
- Typography: High-contrast geometric display & Korean sans (Pretendard / Noto Sans KR / Space Grotesk) paired with monospace (JetBrains Mono) for URLs, check codes (CR-01~SL-03), timestamps, and terminal output.

LAYOUT (Desktop 1440x900):
1. Minimal Top Bar (1px bottom border #232329):
   - Left: Wordmark "ANTI-HERO // 출시 생존 검문소"
   - Right: Two sharp monospace status chips: "ENGINE: 90% DETERMINISTIC · 10% LLM" and "0.01s GUARD ACTIVE"
2. Asymmetric 2-Column Editorial Hero Grid (1px hairline dividers):
   - Left Column (60%):
     - Sharp display headline: "배포 버튼 누르기 전에, 먼저 부숴줄게."
     - Concise 1-line subtitle: "URL 하나만 넣어. 15초 만에 진상 파괴·요금 누수·3초 이탈·AI 티까지 원패스로 털어준다."
     - Stark full-width URL input bar with monospace placeholder "https://your-vibe-app.com" paired with a high-contrast Talisman Yellow (#F5C542) sharp-edged primary button: "살생부 뽑기"
     - Directly below the input bar, a secondary 1px-outlined button: "URL 없으면? 허술한 데모 앱 부숴보기"
   - Right Column (40%):
     - Dedicated matte-black frame featuring the attached mascot (matte-black 3D mini Korean Grim Reaper wearing a tilted black traditional gat hat, yellow "404" red-ink talisman taped over one eye, cynical glowing amber eye, tiny fang).
     - Below or beside the mascot, a sharp 1px-bordered speech callout box: "로컬 주소나 네이버·구글 가져오면 컷한다. 네가 만든 사이트나 가져와."
3. Below Hero — Compact 4-Column Hairline Spec Strip (NOT puffy cards):
   - 4 equal cells divided by 1px vertical hairlines:
     - "01 CRASH" / "진상 파괴" (광클 중복 발사 · 입력 폭탄 · 유령 에셋)
     - "02 LEAK" / "요금·시크릿 누수" (API 루프 · 비만 에셋 · 소스맵/키 노출)
     - "03 BOUNCE" / "3초 이탈" (390px 모바일 넘침 · 팝업 길막 · 3G 백지)
     - "04 SLOP" / "AI 티 지수" (과잉 굴곡 · 클리셰 장식 · 한글 타이포 누락)
4. Subtle Inline Reference State (bottom-right corner or compact preview banner):
   - Show a compact sample inline alert banner with a 1px Talisman Yellow (#F5C542) border demonstrating the easter-egg domain cutoff state: "[BLOCKED // 0.01s GUARD] 네 컴퓨터 안방 주소잖아. 거길 뚫으려면 웹 말고 내 로컬 MCP를 꽂아."
```

---

## Prompt 2 — Screen 2: 원패스 스캔 진행 콘솔 (`ScanStage.tsx`)

> **사용법:** Screen 1과 **같은 Stitch 프로젝트**에서 이어서 실행하세요.

```text
Continue in the exact same Anti-Hero Design DNA (matte obsidian #09090B, surface #111114, 1px hairline borders #232329, Talisman Yellow #F5C542, Stamp Red #E63946, sharp 0px-4px corners, zero purple gradients, zero glassmorphism).

Design Screen 2 (Desktop 1440x900): Active One-Pass Scan Stage ("원패스 스캔 콘솔").

LAYOUT (Centered forensic inspection console, max-width 1080px):
1. Console Header Bar (1px bordered):
   - Left: Monospace target label "TARGET: https://demo-target.antihero.dev"
   - Right: Live tabular-nums telemetry pills:
     - "07.4s / 15.0s MAX"
     - "4.2 MB / 15.0 MB CAP"
     - Red-accented chip: "WRITE REQUESTS INTERCEPTED: 4 BLOCKED"
2. Main 2-Column Split (1px vertical divider):
   - Left Column (35% — Mascot Inspection Booth):
     - Matte-black frame with the mini Korean Grim Reaper mascot watching the scan cynically.
     - Active monospace stamp badge: "SCANNING: DESKTOP 1440px -> MOBILE 390px"
     - 4-step vertical module progress rail:
       - [DONE] 01 CRASH (진상 파괴)
       - [RUNNING] 02 LEAK (요금·시크릿 누수) — highlighted in Talisman Yellow #F5C542
       - [QUEUED] 03 BOUNCE (3초 이탈)
       - [QUEUED] 04 SLOP (AI 티 지수)
   - Right Column (65% — Live Forensic Terminal Log):
     - Dark monospace terminal stream (JetBrains Mono) with timestamped check rows:
       - "[00.8s] GUARD    도메인 SSRF 검증 통과 -> 시크릿 컨텍스트 기동"
       - "[01.2s] CR-01    광클 5회 발사(150ms) -> POST /api/order 4회 중복 시도 가로챔 [CRITICAL]" (Stamp Red tag)
       - "[03.8s] CR-02    입력 폭탄 5,000자·이모지 주입 -> Uncaught TypeError 포착 [CRITICAL]" (Stamp Red tag)
       - "[04.5s] CR-03    og:image URL 404 응답 확인 (공유 카드 파손) [CRITICAL]" (Stamp Red tag)
       - "[05.1s] LK-03    번들 및 .js.map 소스맵 공개 노출 스캔중..." (Talisman Yellow active cursor)
     - Bottom of terminal: Slim 2px Talisman Yellow progress bar and single-line status note "page.route 문턱 차단 활성: 외부 DB·결제 요청 0건 전송".
```

---

## Prompt 3 — Screen 3: 살생부(Survival Verdict) 리포트 (`VerdictCard.tsx` + `ModuleTabs.tsx` + `PatchPrompt.tsx`)

> **사용법:** 역시 **같은 Stitch 프로젝트**에서 실행하세요.

```text
Continue in the exact same Anti-Hero Design DNA (matte obsidian #09090B, surface #111114, 1px hairline borders #232329, Talisman Yellow #F5C542, Stamp Red #E63946, sharp 0px-4px corners, zero purple gradients, zero glassmorphism).

Design Screen 3 (Desktop 1440px scroll page): Survival Verdict Report ("살생부 리포트").
Structure into 3 distinct vertical bands inside a centered max-width 1160px container:

BAND 1 — Top Band: Shareable "살생부 (SURVIVAL VERDICT)" Certificate Card:
- Designed like an official Korean Death Note / forensic inspection certificate that developers screenshot and share on X or Disquiet.
- Crisp 1px border in Stamp Red (#E63946) with corner registration marks and top-right utility buttons: "[살생부 이미지 저장]" and "[다시 스캔]".
- Two-column interior:
  - Left: Mini Korean Grim Reaper mascot portrait + bold angled red ink stamp "DOA" with Korean sub-stamp "출시 즉시 사망" + sharp headline: "이대로 열면 10분 만에 저승행이야. 404 부적 붙이고 간다." + target URL & scan timestamp in monospace.
  - Right: Monospace KPI ledger (tabular-nums, 1px hairline rows):
    - "치명 결함 (CRITICAL)": "3건" (Stamp Red #E63946)
    - "방문자 1,000명당 초과 API 호출": "+4,000 req"
    - "방문자 1,000명당 트래픽 낭비": "12.4 GB"
- Visually decoupled bottom footer strip inside the card (1px top border):
  - Label: "AI SLOP METER (디자인 별도 지수)"
  - Horizontal segmented bar gauge at "68%" with muted note: "생존 등급(DOA/BLEEDING/SPARED)과 무관한 참고 지표"

BAND 2 — Middle Band: 4-Module Forensic Matrix:
- Sharp segmented tab bar (no pill buttons, flat 1px bottom underline):
  - "01 CRASH [3 FAIL]" (active, Talisman Yellow #F5C542 bottom border)
  - "02 LEAK [2 WARN]"
  - "03 BOUNCE [2 WARN]"
  - "04 SLOP [68%]"
- Split content grid (1px border):
  - Left (55%): 3 dense hairline-separated check rows for CRASH:
    1. "CR-01 광클 중복 발사" | Red "FAIL" stamp | "150ms 간격 5회 클릭 시 POST /api/order 4회 중복 발사 포착" | monospace selector chip "button.checkout-submit"
    2. "CR-02 입력 폭탄 & 런타임 에러" | Red "FAIL" stamp | "5,000자 장문·이모지 주입 시 Uncaught TypeError 발생" | monospace selector chip "textarea#memo"
    3. "CR-03 유령 에셋 & 공유 카드 파손" | Red "FAIL" stamp | "og:image URL 404 응답 및 깨진 썸네일 2건 검출" | monospace selector chip "meta[property='og:image']"
  - Right (45%): Evidence Screenshot Viewer:
    - Browser-framed failure capture mockup with a red bounding box highlight around the submit button and monospace caption: "EVIDENCE CAPTURE · CR-01 · 01.2s · Desktop 1440x900"

BAND 3 — Bottom Band: Hero Turn (LLM 10% Briefing & One-Shot Patch Prompt):
- 2-column grid (1px bordered):
  - Left (35%): "저승사자 3줄 팩폭" — 3 crisp, cynical bullet lines in Korean explaining what breaks first in production.
  - Right (65%): "[AI 코딩 에이전트 원샷 수정 지시서]" — dark monospace code-editor block formatted for Cursor / Antigravity / Claude Code, with a high-contrast Talisman Yellow (#F5C542) button in the top-right header: "[프롬프트 원클릭 복사]".
```

---

## Prompt 4 — Mobile Responsive Check (`390×844` 살생부 뷰)

```text
Adapt Screen 3 (Anti-Hero 살생부 Survival Verdict Report) into a Mobile viewport (390x844) preserving the exact same Design DNA (matte obsidian #09090B, 1px hairline borders #232329, Talisman Yellow #F5C542, Stamp Red #E63946, sharp 0px-4px corners).

Mobile-specific constraints:
- Zero horizontal scroll (strictly fits 390px width).
- All buttons and module tabs meet minimum 44x44px touch targets.
- Korean copy uses clean word-break: keep-all without awkward mid-word line breaks.
- Single-column vertical stack:
  1. Compact top bar with target URL truncated cleanly + "[다시 스캔]"
  2. Stacked "DOA — 출시 즉시 사망" verdict header with mini mascot + tabular-nums KPI grid + decoupled "AI SLOP METER 68%" strip
  3. Horizontally scrollable or 2x2 sharp grid module selector ("01 CRASH", "02 LEAK", "03 BOUNCE", "04 SLOP") + stacked check rows and evidence screenshot
  4. Compact 3-line Grim Reaper briefing + full-width dark patch prompt box
  5. Sticky bottom action bar with full-width Talisman Yellow CTA: "[에이전트 수정 프롬프트 복사]"
```
