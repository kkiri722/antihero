# Anti-Hero 17대 판정 기준 & 튜닝 노트

## 1. 원칙
- 17개 항목 판정은 **100% 결정론적**(Playwright + Python 룰)이며 LLM API 키 유무와 무관합니다. `GEMINI_API_KEY`는 [hero_patch.py](../backend/reporter/hero_patch.py)의 3줄 브리핑·수정 프롬프트 문구에만 영향을 줍니다.
- 원패스 스캔 순서: 데스크톱(`1440×900`) 비파괴 검사(`BN-02`, `SL-01~03`, `CR-03`, `CR-04`, `LK-01~06`) → **실사용 Happy-Path(`CR-05`)** → 파괴 검사(`CR-01`, `CR-02`) → 모바일(`390×844`) 재접속(`BN-01`, 모바일 `BN-02`) → 격리 콜드 캐시 Slow 4G(`BN-03`).
- 전역 가드레일: `context.route("**/*", handle_route)`로 모든 페이지/탭에서 쓰기·결제 차단 및 SSRF 검증 적용. 전체 **15.0초**(`MAX_SCAN_SEC`), 누적 전송 **15MB**(`MAX_BYTES`) 상한 — [browser_runner.py](../backend/engine/browser_runner.py#L14-L15).

---

## 2. 17대 판정 기준표

| 코드 | 측정 방법 | 실패 기준 (현재 값) | 조정 위치 |
| :--- | :--- | :--- | :--- |
| **CR-01**<br>광클 중복 발사 | 상위 2개 독립 CTA/제출 버튼(`data-ah-target`)을 `0.15초` 간격 최대 5회 클릭 (비활성화 시 정상 방어로 중단) | 분석 비콘 제외 동일 쓰기 엔드포인트 `≥ 2회` | `mod_crash.py` (`ANALYTICS_BEACON_TOKENS`, `0.15`, `v >= 2`) |
| **CR-02**<br>입력 폭탄 & 에러 | 상위 2개 입력창(`data-ah-input`)에 공백 300·이모지·특수문자·5,000자 주입 | `pageerror` → `DOA`, 자사 `console.error`(자체 차단 제외) → `BLEEDING` | `mod_crash.py` `check_cr02_input_bomb` |
| **CR-03**<br>유령 에셋 & OG | 가시 깨진 `<img>`·자사 핵심 에셋 4xx+ vs `og:title`/`og:image`(리다이렉트 SSRF·`image/*`·`≤5MB`)·파비콘/외부 4xx+ | 1st-party 에셋/깨진 `<img>` → `DOA`, OG 누락·파손/파비콘 → `BLEEDING` | `mod_crash.py` `check_cr03_assets_and_og` |
| **CR-04**<br>스택 트레이스 노출 | 수집된 자사 `4xx/5xx` 응답 및 HTML 본문에서 Python/Node 스택 트레이스·DB 에러·디버거 패턴 검사 (추가 요청 0) | 스택/디버거 패턴 `≥ 1건` → `BLEEDING` | `mod_crash.py` `check_cr04_stack_traces` |
| **CR-05**<br>핵심 기능 실사용 | 시맨틱 정상 값 입력+1회 제출(`S1~S4` 반응) + 대표 위젯 최대 4개 조작 + 신규 텍스트 `NaN`/`undefined` 오염 차분 (최대 2.5초) | 조작 중 `pageerror` → `DOA`, 무반응 데드 UI·`NaN` 등 오염 출력 → `BLEEDING` | `mod_functional.py` `check_cr05_happy_path` |
| **LK-01**<br>API 중복 호출 | 첫 요청 후 `5.0초` 내 `fetch`/`xhr`를 `메서드+경로+정렬쿼리+본문해시`별 집계 (자체 차단·분석·4xx+ 백오프 재시도 제외) | 동일 엔드포인트 `≥ 3회` (초과분 `(n-1)×1,000` 산출) | `mod_leak.py` (`5.0`, `v >= 3`, `0.85s` gap) |
| **LK-02**<br>비만 에셋 폭탄 | CDP `Network.loadingFinished.encodedDataLength` 기준 실제 전송 바이트 합산 | 단일 이미지 `> 1.0MB` 또는 총량 `> 5.0MB` (`300KB` 초과분×1,000명 GB) | `mod_leak.py` (`image_limit`, `total_limit`), `browser_runner.py` CDP |
| **LK-03**<br>시크릿·소스맵 | JS + 인라인 `<script>`(2MB 상한) 고신뢰 키(`sk_live_`, `sb_secret_`, JWT `service_role`, `AKIA`, `ghp_`) + `AIza` 문맥 분기 + 병렬 ECMA-426 `.js.map` JSON 검증 | 서버 키·Gemini `AIza`·유효 `.js.map` → `DOA`, Firebase/Maps `AIza` → `BLEEDING` | `mod_leak.py` (`SERVER_SECRET_PATTERNS`, `AIZA_RE`, `_probe_sourcemap`) |
| **LK-04**<br>민감 파일 노출 | 대상 루트에 `/.env`, `/.git/HEAD` 각 1회 GET (SSRF 가드, SPA HTML Fallback 제외, 키 이름만 기록) | `/.env` 민감 키 ≥ 2줄 또는 `/.git/HEAD` 유효 ref/SHA `200 OK` → `DOA` | `mod_leak.py` `_probe_sensitive_file` |
| **LK-05**<br>SDK·SSR 비밀 혼입 | 번들 내 `dangerouslyAllowBrowser: true` 및 `#__NEXT_DATA__`/인라인 SSR 페이로드 내 비밀 키 직렬화 검사 | 안전장치 해제 또는 비플레이스홀더 비밀 직렬화 → `DOA` | `mod_leak.py` `check_lk05_payload_and_sdk` |
| **LK-06**<br>보안 헤더·CORS·쿠키 | 응답 헤더의 위험 CORS(`*`+`Credentials:true`), `nosniff`/`XFO·CSP`/`HSTS` 중 2개 이상 누락, 인증 추정 쿠키 플래그 확인 | 위험 CORS, 보안 헤더 2개+ 누락, 또는 `HttpOnly`/`Secure` 누락 → `BLEEDING` | `mod_leak.py` `check_lk06_security_headers` |
| **BN-01**<br>모바일(`390px`) 넘침 | `scrollWidth > innerWidth+2`, 비스크롤 영역 버튼 이탈, WCAG 2.2 AA `24×24px` + 24px 원형 간격(인라인 `<a>`·숨김 제외) | 가로 스크롤·버튼 이탈·`24×24px` 미달 밀집 타깃 `≥ 1건` | `mod_bounce.py` `check_bn01_mobile` |
| **BN-02**<br>첫 화면 팝업 길막 | 불투명 `fixed`/`sticky` & `z ≥ 10` 요소 점유율 (`pointer-events: none`·`<header>`·`<nav>`·법적 쿠키 배너 예외) | 데스크톱 `≥ 35%`, 모바일 `≥ 30%` 가림 | `mod_bounce.py` `check_bn02_popup` |
| **BN-03**<br>저속망 백지 지옥 | 격리 컨텍스트(`service_workers="block"`, 캐시 OFF, `context.route`) CDP Slow 4G(`562.5ms`, `1.47Mbps`) FCP 측정 | FCP `> 3000ms` 또는 미렌더 상태에서 스켈레톤 없음 (잔여 `<3.5s` 시 생략) | `mod_bounce.py` `check_bn03_slow_3g` |
| **SL-01**<br>과잉 굴곡·중첩 | 버튼/래퍼 제외 카드 중 `radius ≥ 20px` 비율×`18` + 3중 이상 시각 카드 중첩×`6`(최대 16) `[추정]` | 합계 최대 `34점` (`< 12`이면 양호) | `mod_slop.py` `isCardLike` |
| **SL-02**<br>AI 클리셰 장식 | `✨🚀⚡🔥` 작은 뱃지×`9` + 보라/인디고 그라데이션(RGB + Tailwind v4 `oklch` `H∈[250,315]`)×`12` | 합계 최대 `33점` (`≤ 9`이면 양호) | `mod_slop.py` `hasPurpleGradient` |
| **SL-03**<br>한글·숫자 타이포 | 다어절 한글 문장(`≥12자`, 공백 포함) `keep-all` 미적용률×`20` + 테이블/단위 숫자 `tabular-nums` 미적용률×`13` | 합계 최대 `33점` (`< 12`이면 양호) | `mod_slop.py` `SL-03` |

---

## 3. 생존 등급 규칙 (`backend/engine/grader.py`)
- **`DOA` (출시 즉시 사망):** `CRASH`/`LEAK`/`BOUNCE` 중 `severity == "critical"` 실패 `1건` 이상 (`CR-01`, `CR-02` pageerror, `CR-03` 1st-party 에셋, `CR-05` 크래시, `LK-03` 서버 키·소스맵, `LK-04`, `LK-05`)
- **`BLEEDING` (수명 단축):** 치명 결함은 없으나 `severity == "warning"` 실패 `1건` 이상 (`CR-02` console.error, `CR-03` OG 누락, `CR-04`, `CR-05` 데드 UI/`NaN`, `LK-01/02`, `LK-03` 공개 `AIza`, `LK-06`, `BN-01/02/03`)
- **`SPARED` (생존 유예):** `CRASH`, `LEAK`, `BOUNCE` 전부 통과
- **AI 티 지수 (`0~100%`):** `SL-01 + SL-02 + SL-03` 합산. 생존 등급(`DOA`/`BLEEDING`/`SPARED`)에는 전혀 영향 없음.

---

## 4. 알려진 한계 / 조정 현황
- [x] **BN-01 과민 해결 (v1.1a):** WCAG 2.2 SC 2.5.8(`24×24px` + 원형 간격 예외 + 인라인 `<a>` 제외) 적용 완료.
- [x] **LK-02 정확도 해결 (v1.1a):** CDP `encodedDataLength` 실측 전환 완료 (`1.0MB`/`5.0MB`).
- [x] **BN-03 캐시 오염 및 라우트 우회 해결 (v1.1a):** `context.route` 전역 승격 + 격리 콜드 캐시 Slow 4G 전환 완료.
- [x] **셀렉터 표기 다듬기 해결 (v1.1b):** Tailwind 변형 접두사(`active:scale-[0.98]` 등) 유틸리티 필터링 완료.
- [ ] **CR-01/02 범위:** 상위 2개 버튼/입력창까지 확장했으나 로그인 뒤 화면은 v2 로컬 MCP에서 지원 예정.
- [ ] **SL 가중치 보정:** `18 / 16 / 9 / 12 / 20 / 13` 가중치는 실사이트 코퍼스(200개) 기반 보정 전 `[추정]` 값.

---

## 5. 튜닝 로그

| 날짜 | 대상 URL | 항목 | 변경 전 → 후 | 이유 |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-15 | `chongmubot.vercel.app` | (기준선) | `BLEEDING`, slop `45%`, `BN-01` 실패(44px 미달 3건), `SL-01`/`SL-03` 참고 | 첫 실사이트 측정 |
| 2026-12-15 | `chongmubot.vercel.app` | `v1.1a` 일괄 보정 + `CR-05` | `BLEEDING` → `SPARED` (`10/10`), slop `45%` → `36%`, `BN-03` FCP `2.11초`, `9.7초` 완료 | WCAG 2.2 AA(`24px`), CDP 콜드 캐시, `SL-01/03` 문맥 필터 적용 |
| 2026-12-15 | `chongmubot.vercel.app` | `v1.1b` 신규 4종 + 스택 감지 | `BLEEDING` (`13/14`), `LK-06` 보안 헤더 누락(`nosniff`, `XFO/CSP`) 적발, 스택 `[Vercel, Vite, React, Tailwind CSS]`, `7.75초` 완료 | 신규 패시브 보안 헤더 점검으로 실제 배포 누락 포착 |


---

## 6. 고정 생존 점수 & 사이트 성격별 분기 (`grader.py`)

`slop_score`(AI 티 지수)는 순위 계산에서 완전히 분리되며, 핵심 14종(`CR-*`, `LK-*`, `BN-*`)의 실패 항목만 100점 만점에서 매운맛 고정 감점한다.

### 사이트 성격 분기 (`site_profile`)
- **인증·백엔드 앱 (`has_auth`)**: 비밀번호 입력창·로그인/가입 UI·인증 쿠키가 감지된 사이트 → `LK-06` 보안 헤더/쿠키 누락 시 **`-26점`**
- **데이터·폼 앱 (`has_backend`)**: 폼 입력 또는 API 요청/Supabase·Firebase·Next.js 감지 → `LK-06` 누락 시 **`-20점`**
- **정적·랜딩 앱**: 위 요소가 없는 단순 정적/소개 페이지 → `LK-06` 누락 시 **`-16점`**

### 감점 규칙 & DOA 상한
- **치명 결함 (`critical`)**: `LK-03`/`LK-04`/`LK-05` 각 `-45점` (보안 치명 상한 **최대 30점**), `CR-01`/`CR-02`/`CR-03`/`CR-05` 각 `-30점` (`DOA` 상한 **최대 38점**)
- **경고 (`warning`)**: `LK-03` `-24점`, `CR-04`/`LK-01` `-20점`, `CR-05`/`LK-02` `-18점`, `CR-02` `-16점`, `CR-03`/`BN-01`/`BN-02`/`BN-03` `-14점`

### 점수 → 상위 % 고정 앵커 커브 (구간 선형 보간, `[1, 99]`)
| 생존 점수 | 상위 % | 해석 |
|---:|---:|---|
| 100 | 1% | 결함 없음 (`SPARED`) |
| 92 | 8% | 최상위권 |
| 82 | 28% | 가벼운 경고 1건 (`74~84점`은 경고 1건대) |
| 70 | 48% | 경고 2건 수준 (`kkiriplug`류) |
| 55 | 68% | 다수 경고 |
| 40 | 82% | `DOA` 비보안 상한(`38점` ≈ 상위 83%) |
| 25 | 92% | 보안 `DOA`(`30점` ≈ 상위 89%) / 심각 붕괴 |
| 0 | 99% | 배포 불가 |
