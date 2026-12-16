# Anti-Hero v2.2 Master Product & Engineering Specification (통합 최종본)

> **문서 지위 (Single Source of Truth):**
> 본 문서는 초기 v1 MVP 명세, 1·2차 딥리서치(`research.md`, `anti_agent_research.md`), LLM 0% 실사용 검증(`anti_hero_llm_0.md`), `Anti-Hero 판정기준서 v2.0`, 그리고 `v2.1 코어 핫픽스`를 하나로 통합·최신화한 **Anti-Hero 공식 마스터 명세서**입니다. Google Antigravity 및 개발 에이전트는 구버전 문서 대신 본 v2.2 명세서를 최우선 기준으로 삼아야 합니다.

---

## 1. 프로젝트 정체성 · 철학 · 웹/MCP 경계

### 1-1. 핵심 정의 및 브랜드 페르소나
* **한 줄 정의:** 바이브코더·1인 빌더가 배포 직전 URL(+선택 Public GitHub)만 넣으면 15초 만에 **파괴·실사용(CRASH) · 보안·요금 누수(LEAK) · 이탈·유입·법적 기본기(BOUNCE) · 소스 위생(REPO) · 디자인 개성(SLOP)**을 100% 결정론적으로 검문하고, 사고 없는 2단계 복붙 패치 지시서와 공유용 살생부 카드를 발급하는 **출시 생존 검문소**.
* **마스코트 & 톤앤매너:** 한쪽 눈에 빨간 세로 글씨 `404` 노란 부적을 붙이고 검은 갓을 삐딱하게 쓴 무광 블랙 3D 꼬마 저승사자. 과장된 친절 없이 짧고 시니컬하게 팩폭하되, 실제 상용 서비스 체급에 빗대어 살릴 길을 알려주는 '욕하면서 살려주는 안티히어로' 톤 유지.
* **판정 100% 결정론 원칙 (LLM 의존도 0%):** 전체 검문 항목의 점수·등급·티어는 Playwright 실브라우저 조작, CDP 네트워크 실측, 정규식/AST 정적 분석만으로 100% 재현 가능하게 산출합니다. 경량 LLM(`GEMINI_API_KEY`)은 최종 JSON 요약 말투 보강에만 선택적으로 1회(2.5초 하드 타임아웃) 관여하며 미설정 시 100% 로컬 템플릿으로 동작합니다.

### 1-2. 실행 표면 2원화 (`ScanPolicy` 아키텍처)
현재 100% 집중 범위는 **웹사이트(Public Web v2.x)** 완성도와 바이럴이며, 향후 로컬 IDE 에이전트용 **로컬 MCP(`antihero-mcp`)**가 동일 코어(`antihero-core`)를 재사용할 수 있도록 `ScanPolicy`로 경계를 엄격히 분리합니다.

| 구분 | 공개 웹 서비스 (`mode="public_web"` — 현재 집중) | 로컬 MCP 서버 (`mode="local_mcp"` — 차기 확장) |
| :--- | :--- | :--- |
| **검사 입력** | 공개 배포 URL + (선택) Public GitHub 레포 | `localhost:3000`, 스테이징 URL, 로컬 워크스페이스(Private 포함) |
| **네트워크·쓰기** | 사설 IP·빅테크·정부 차단, HTTP/WebSocket 쓰기 원천 차단 | `localhost` 허용, 개발자 승인 시 테스트 DB 실제 CRUD 허용 |
| **인증 범위** | 비로그인 외부 방문자 시점 (`로그인 벽` 감지 시 예외 라벨) | Playwright `storageState` 주입으로 로그인 뒤 화면·2계정 BOLA 실증 |
| **핵심 출력** | 10단계 살생부 리포트, 동적 OG 퍼머링크, 2단계 안전 복붙 프롬프트 | IDE 내부 `scan_local_url` → 패치 → `verify_fix` 자율 폐루프 |

---

## 2. 전역 안전 가드레일 & 백엔드 생존 인프라 (Step A-1)

### 2-1. 도메인 컷오프 & 리다이렉트 SSRF 원천 차단
1. **0.01초 이스터에그 컷오프:** 브라우저 기동 전 사설/루프백/링크로컬 IP(`localhost`, `127.0.0.1`, `10.*`, `172.16-31.*`, `192.168.*`, `169.254.169.254`, IPv6 `::1`, `fc00::/7`, `::ffff:127.0.0.1`), 정부·금융(`.go.kr`, `.gov`, 은행권), 거대 빅테크(`naver.com`, `google.com` 등)를 즉시 차단하고 캐릭터 전용 대사를 반환합니다.
2. **리다이렉트 홉마다 수동 IP 재검증 (302 SSRF 방어):** Playwright 기본 `route.continue_()`는 HTTP `302` 리다이렉트의 다음 홉에 라우트 핸들러를 재호출하지 않으므로 DNS Rebinding 및 내부망 우회에 취약합니다. 외부 요청 추적 시 `max_redirects=0`(또는 매 리다이렉트 `Location` 대상 DNS 재해석)으로 사설 IP 전환을 차단하고, Chromium 실행 플래그에 `--host-resolver-rules` 보호를 병행합니다.

### 2-2. HTTP 2단계 쓰기 인터셉트 + WebSocket 쓰기 차단 (`browser_runner.py`)
1. **전역 컨텍스트 부착:** 단일 탭이 아닌 `context.route("**/*", ...)`에 부착하여 격리 탭(`BN-03` 등)의 가드레일 우회를 막습니다.
2. **HTTP 쓰기 2단계 가로채기 (`CR-01`·`CR-05` 오탐 제거):**
   * `PASSIVE_LOAD` 구간에서는 순수 조회성 GraphQL(`query` 전용, `mutation` 미포함) 및 분석 비콘만 통과시킵니다.
   * `ACTIVE_ATTACK` 구간(`CR-05` → `CR-01` → `CR-02` 순서 고정)에서는 모든 `POST/PUT/PATCH/DELETE` 및 결제 도메인(`toss`, `stripe`, `portone`, `iamport`, `paypal`)을 가로채 기록하되, **`await asyncio.sleep(1.1)` 가상 지연을 주입한 뒤 `429 Too Many Requests` (`X-AntiHero-Mock: blocked-write`)로 응답**합니다. (로딩 잠금이 정상 구현된 버튼이 0ms mock 때문에 잠금이 풀려 치명 오탐되는 현상 및 빈 `200 {}` 스키마 파싱 크래시 방지; 차단 직후 300ms 내 가짜 에러는 `CR-02/05` 집계에서 마스킹 제외)
3. **WebSocket 실시간 DB 오염 차단 (신규 필수):** `context.route`는 `wss://` 프레임을 막지 못하므로 Supabase Realtime·Firebase RTDB·Convex 앱에 입력 폭탄(`CR-02`)을 쏘면 운영 DB가 오염됩니다. Playwright **`context.route_web_socket("**/*", ...)`**을 등록하여 `PASSIVE_LOAD`에서는 수신만 허용하고, **`ACTIVE_ATTACK` 진입 시 클라이언트→서버 방향 송신(뮤테이션) 프레임을 즉시 드롭**합니다.

### 2-3. 저비용 고안정 서버 인프라 규격
* **상주 Chromium 컨텍스트 풀링:** 매 요청 `chromium.launch()`를 금지하고 워커당 상주 브라우저(`--disable-dev-shm-usage`, `--disable-gpu`)에서 격리 `BrowserContext`만 생성·폐기하며 50회 스캔마다 프로세스를 재기동해 메모리 누수를 방지합니다.
* **동시성·예산 하드 리밋:** `asyncio.Semaphore(2~3)`, 원패스 `15.0초` 타임아웃, CDP `encodedDataLength` 누적 `15MB` 초과 시 비문서 리소스 즉시 중단, IP당 일일 무료 스캔 제한, `SQLite WAL` 모드(`PRAGMA journal_mode=WAL;`) 기본 활성화.
* **GitHub API 쿼터 병목 해소:** 비인증 Contents API(시간당 60회) 대신 서버 GitHub PAT 기반 `GET /repos/{owner}/{repo}/git/trees/{sha}?recursive=1` 단일 호출(ETag 조건부 요청으로 `304` 시 쿼터 미차감)로 전체 트리를 받고, 실제 분석 파일만 `raw.githubusercontent.com` CDN에서 비동기 병렬 패치합니다.

---

## 3. 공정 판정 수식 · 체급 분기 · 10단계 티어 캡 (`grader.py`)

### 3-1. 모드별 가중치 100점 배분 & `SKIPPED_BUDGET` 재정규화
* **모드별 기둥 배점:**
  * **정밀분석 (URL + GitHub):** 보안(`LEAK`) `30` + 안정성(`CRASH`) `25` + 속도·UX·법적(`BOUNCE`) `20` + 소스·정리(`REPO`) `15` + 디자인·개성(`SLOP`) `10` = **100점**
  * **URL 단독 (런타임):** 보안 `35` + 안정성 `30` + 속도·UX·법적 `25` + 디자인·개성 `10` = **100점**
  * **GitHub 단독 (정적 코드):** 보안 `60` + 소스·정리 `40` = **100점**
* **기둥 점수 환산 공식 (`LEAK`, `CRASH`, `BOUNCE`, `REPO` 공통, 25점 단위 기준):**
  * 개별 검문 상태는 `PASS`, `FAIL`, `NOT_APPLICABLE`(분자·분모 모두 제외), `SKIPPED_BUDGET`(예산 초과 미실행 — 자동 만점 통과 금지) 4가지로 분리합니다.
  * 실행 완료 집합 $E_p$와 예산 생략 집합 $K_p$에 대해 최대 감점 가중치 $M_i$ 기준 커버리지 $C_p = \frac{\sum_{i \in E_p} M_i}{\sum_{i \in E_p \cup K_p} M_i}$를 구하고, 기둥별 0점 하한(Floor)을 적용해 환산합니다:
    $$R_p = \max\left(0,\; 25 - \frac{\sum_{i \in E_p} D_i}{C_p}\right), \qquad S_p = R_p \times \frac{W_p}{25}$$
  * 디자인 기둥은 기본 `6.0`점에서 감점(`SL-01~04`, 최대 `-6`)과 가산점(`SL-05`, 최대 `+4`)을 합산해 $[0, 10]$으로 클램핑합니다.

### 3-2. 3체급(`site_profile`) 공정 기준
단순 프레임워크명이 아니라 **실제 런타임 표면(입력 폼, API/BaaS 호출, 비밀번호/OAuth 인증 UI·쿠키)** 기준으로 자동 분류해 차등 임계값을 적용합니다.
1. **정적·랜딩 앱:** Slow 4G FCP `≤2.2s` / 총 `2.0MB`, 이미지 `500KB`, 단일 JS `350KB` / 보안 헤더 누락 `-4점` (CORS·쿠키 위험 시 `-11`)
2. **데이터·폼 앱:** Slow 4G FCP `≤3.0s` / 총 `4.0MB`, 이미지 `1.0MB`, 단일 JS `600KB` / 보안 헤더 누락 `-8점`
3. **인증·백엔드 풀스택 앱:** Slow 4G FCP `≤3.8s`(또는 `2.0s` 내 스켈레톤 렌더) / 총 `6.5MB`, 이미지 `1.2MB`, 단일 JS `900KB` / 보안 헤더 누락 `-10점`

### 3-3. 안전 상한 캡(Ceiling Cap) 우선순위 체인 & 10단계 티어
복수 조건 해당 시 가장 낮은 점수 상한(`min`)이 항상 우선합니다.
1. **보안 치명 1건+ (`LEAK` critical 또는 `GH-01` 레포 시크릿):** **최대 24점 캡** → `로컬 PC 봉인 · 긴급 대피 (0~24)`
2. **안정성 치명 1건+ (`CRASH` critical):** **최대 39점 캡** → `배포 차단 · 즉사 (25~39)`
3. **치명 0건이나 다수 경고 누적으로 원점수 ≤ 39점:** **최소 40점 하한 보정** → `응급실 직행 D (40~49)` (`50~59`: `해커톤 발표 3분 컷 C`, `60~69`: `클로즈드 테스트급 C+`, `70~77`: `지인 단톡방 베타급 B`, `78~84`: `오픈 베타급 B+`)
4. **예산 초과로 전체 유효 커버리지 $C_{\text{total}} < 0.80$:** **최대 77점 캡** → `지인 단톡방 베타급 B (일부 검문 생략)`
5. **실서비스 경고(`release` 축 warning) 1건+:** **최대 89점 캡** → 최대 `출시 직전 A (85~89)`
6. **정리 참고(`hygiene` 축) 1건+ (치명 0 · 경고 0):** **최대 95점 캡** → `상용 출시 가능 A+ (90~95)`
7. **결함 전무 (치명 0 · 경고 0 · 정리 참고 0):** `96~100점` → `상용 프로덕션 S`
   * **모드·표면 예외 라벨:** ① GitHub 단독 모드는 90점+ 달성 시에도 **`정적 코드 검문 S/A+ (런타임 URL 미검증)`** 표기, ② 정적 앱 중 적용 가능 검사 ≤ 8건은 **`디지털 명함 · 티저 전단지급`**, ③ 초기 접속 시 강제 로그인 리다이렉트 또는 `<main>` 80%+ 단일 로그인 폼은 **`대문 경비실만 합격 (로그인 내부 미검증)`** 라벨을 부여해 빈 페이지·로비 과대평가를 원천 차단합니다.

---

## 4. 전체 검문 항목 명세 (기존 32개 정밀 보정 + 고가치 보강 통합)

* **`CRASH` (안정성·실사용 5종):**
  * `CR-01` 광클 중복 발사 (`data-ah-target` 정확 타겟팅, 1.1초 가상 지연 mock 아래 동일 쓰기 API ≥ 2회 시 치명 `-14`)
  * `CR-02` 입력 폭탄 & 에러 (공백·이모지·특수문자 5,000자 주입, 자사 `pageerror` 치명 `-14` / 자사 `console.error` 경고 `-5`, 자체 차단 에러 제외)
  * `CR-03` 깨진 가시 이미지·1st-party 핵심 에셋 4xx/5xx (치명 `-14`, 파비콘/외부 4xx 경고 `-5`, OG는 `GR-01` 전담)
  * `CR-04` 프로덕션 스택 트레이스·DB/Prisma 에러 노출 (경고 `-7`)
  * `CR-05` LLM 0% 시맨틱 Happy-Path 실사용 + 대표 위젯 4개 조작 + 신규 생성 텍스트 `NaN`/`undefined`/`[object Object]`/`Invalid Date` 차분 검증 (조작 중 `pageerror` 치명 `-14`, 완전 무반응 데드 UI·오염 출력 경고 `-5`)
* **`LEAK` (보안·요금 누수 11종 — `LK-11` 통합):**
  * `LK-01` 초기 5초 동일 엔드포인트(정렬 쿼리+바디 해시 포함, 백오프 재시도 제외) 중복 호출 (`-5/-8`)
  * `LK-02` CDP `encodedDataLength` 실측 체급별 비만 에셋·단일 JS 번들 (`-3/-7`)
  * `LK-03` 번들 시크릿(`sk_live_`, `sk-proj-`, `sk-ant-`, `sb_secret_`, JWT 디코딩 `service_role`, Gemini 문맥 `AIza` 치명 `-18` / 일반 Firebase `AIza` 경고 `-9`) & 유효 ECMA-426 `.js.map` (시크릿 포함 시 치명 `-18`, 단순 소스맵은 URL 단독 경고 `-7` / 퍼블릭 레포 동시 입력 시 `hygiene -1`)
  * `LK-04` 루트 `/.env`, `/.git/HEAD` 실제 노출 (SPA HTML 폴백 제외, 치명 `-18`)
  * `LK-05` `dangerouslyAllowBrowser: true` 및 `__NEXT_DATA__` / **Next.js App Router `self.__next_f.push` RSC 스트림** 시크릿 직렬화 (치명 `-18`)
  * `LK-06` 위험 CORS(`*` + Credentials), 체급별 필수 보안 헤더(`nosniff`, `XFO/CSP`, `HSTS`), 인증 쿠키(`HttpOnly`/`Secure`) 누락 (`-2 ~ -11`)
  * `LK-07` **BaaS(Supabase/Firebase) 노출 2중 감사:** ① [런타임 패시브] 비로그인 초기 로드 중 앱이 스스로 수신한 Supabase/Firestore JSON에 타인 PII(`email`, `phone`, `billing_key` 등) 다건 배열 노출 시 즉시 치명 `-18`, ② [코드 정적] SQL 내 `ENABLE ROW LEVEL SECURITY` 누락, 민감 테이블 `SELECT/ALL USING (true)`, 변조 가능한 `user_metadata` 참조 정책 적발 시 치명 `-18`
  * `LK-08` 무인증/무한도 LLM API 프록시 라우트(치명 `-18`) 및 `useEffect` 과금 루프(경고 `-7`, 라이브 `LK-01` 통과 시 `hygiene` 하향)
  * `LK-09` 비로그인 `/admin` 실제 관리 UI 노출(**SPA 기본 HTML 폴백·클라 로그인 리다이렉트 오탐 제외**) 및 클라이언트 `is_admin`/`role` 직접 변조 (치명 `-18`)
  * `LK-10` PG 결제 시크릿(`sk_live_`, Toss `live_sk_`) 노출(치명 `-18`), 상용 도메인 테스트 키(`pk_test_`, `test_ck_`, `TC0ONETIME`) 방치 및 서버 결제 승인(`/v1/payments/confirm`)·금액 검증 누락(경고 `-8`)
  * `LK-11` **[보강]** Next.js `"use server"` 변경(insert/update/delete/결제) 서버 액션 함수 내부 인증 세션 검증(`auth()`/`getUser()`) 누락 (코드 정적 치명 `-18`)
* **`BOUNCE` (속도·UX·성장·법적 7종):**
  * `BN-01` 모바일 `390px` 가로 넘침(`>2px`), CTA 이탈, WCAG 2.2 AA `24×24px`(인라인 링크·24px 원형 간격 예외 적용) (`-3 ~ -6`)
  * `BN-02` 첫 화면 불투명 팝업 길막 (`pointer-events: none` 토스트 래퍼·헤더·법적 쿠키 배너 제외, 데스크톱 35%·모바일 30%+ `-5`, 50%+ `-7`)
  * `BN-03` 격리 콜드 캐시(`setCacheDisabled(True)` + `service_workers="block"`) Slow 4G FCP/스켈레톤 검사 (잔여 예산 `<3.5s` 시 Circuit Breaker 생략)
  * `BN-04` OS 다크모드 전환 시 주요 텍스트 명도비 `<2.0:1` 증발 (그라데이션·배경 이미지 조상 요소 오탐 제외, `-3/-6`)
  * `GR-01` 메신저 봇 UA 기준 **Raw HTML `<head>` OG 검증** (`og:title`/`og:image` 존재, **`https://` 절대경로 및 `localhost` 도메인 잔재 여부**, `image/*` MIME, 5MB 이하, 호환성 낮은 `SVG/AVIF` 경고; `-4`)
  * `GR-02` `robots.txt` 전면 차단, 잔류 `noindex`, **`canonical` 로컬호스트 오설정**(경고 `-5`), SPA Soft-404(`hygiene 0`)
  * `LG-01` 회원가입·사전신청·문의 수집 폼(단순 로그인 폼 제외)의 개인정보처리방침 링크 누락, 마케팅 동의 강제(`required`/사전체크), **핸들러 없는 더미 폼(`action="#"`, 단순 `mailto:`)** 적발 (경고 `-6`)
* **`REPO` (소스코드 정리 & CVE 6종 — `release`/`hygiene` 엄격 분리):**
  * `GH-01` 레포 `.env` 커밋 및 실제 서버/DB/SSH 키 하드코딩 (`release` 치명 `-18` → 24점 캡 직행)
  * `GH-02` 고아·불필요 백업 파일 (`hygiene -1`, 아래 5절의 **4단계 오탐 보호 자산 제외 규칙** 필수 적용)
  * `GH-03` 민감 변수(`token/secret/password`) `console.log` 출력(`release` 경고 `-5`) vs 일반 디버그 로그 10건+·미사용 패키지(`hygiene -1`)
  * `GH-04` 환경변수 fallback 없는 프로덕션 클라이언트 `fetch/axios/ws`의 **`localhost`/`127.0.0.1` 하드코딩(`release` 경고 `-7`)** vs 단순 `TODO/Lorem` 주석(`hygiene -1`)
  * `GH-05` `eval()`·미정제 `dangerouslySetInnerHTML`·SQL 문자열 결합(`release` 경고 `-8`) vs 600줄+ 비대 단일 파일(`hygiene -1`, 자동 분할 프롬프트 제외)
  * `GH-06` **[보강]** 기구현된 모노레포 스택+버전 추출 결과를 로컬 SQLite 고위험 CVE 사전(Next.js 미들웨어 우회 `CVE-2025-29927` 등 핵심 50선) 및 타이포스쿼팅 패키지 목록과 0토큰 인메모리 매칭 (`release` 치명/경고)
* **`SLOP` (디자인·개성 v2, 기본 6점에서 `-6 ~ +4` 가감, 0~10점):**
  * 감점: `SL-01` 찍어낸 레이아웃 2개+ 콤보(`-1~-2`), `SL-02` 장식 이모지 도배 및 `rgb`/`oklch` 보라 그라데이션(`-1~-2`), `SL-03` 다어절 한글 `keep-all`·지표 `tabular-nums` 방치(`-1`), `SL-04` `API 연결됨`·`01 / FEATURES`·상투 카피(`-1~-2`)
  * 가산: `SL-05` 비대칭·폴더형 탭 아키텍처, 커스텀 복합 SVG 일러스트(기본 아이콘 제외 `path/g ≥ 8`)·`<canvas>` 모션(`+1~+2`), CSS 토큰 8개+ 및 의도된 폰트 페어링(`+0.5~+1.5`), 마감 디테일(`+0.5`)

---

## 5. 에이전트 삭제 사고를 원천 봉쇄하는 오탐 필터 & 2단계 분리 프롬프트 (Step A-2 · `hero_patch.py`)

코딩 에이전트(Cursor / Claude Code / Antigravity)가 복붙 프롬프트를 실행하다 운영 ML 모델이나 공유 모듈을 `rm -rf`로 삭제하는 참사를 막기 위해 **정적 제외 필터**와 **프롬프트 물리 분리**를 강제합니다.

### 5-1. `GH-02` 고아 파일 4단계 결정론적 보호 규칙 (`DO_NOT_TOUCH` 자동 수집)
1. **인프라·워크플로우 통합 참조 보호:** 코드 `import`뿐 아니라 `Dockerfile`, `docker-compose*.yml`, `.github/workflows/*.yml`, `.gitattributes`, `Procfile`, `vercel.json`, `railway.toml`, `Makefile`, `package.json(scripts)`, `pyproject.toml`에 파일명/스템이 1회라도 등장하면 활성 자산으로 보호합니다.
2. **ML 가중치·데이터셋 무조건 보호:** `.cbm`, `.onnx`, `.pt`, `.pth`, `.safetensors`, `.pkl`, `.joblib`, `.h5`, `.gguf`, `.parquet`, `.csv`, `.sqlite`, `.db`, `.wasm` 확장자는 고아 삭제 후보에서 영구 제외합니다.
3. **독립 실행 빌드·배치 스크립트 보호:** `if __name__ == "__main__":`, `argparse`/`typer`/`click` 포함 파일 및 `scripts/`, `migrations/`, `build_*`, `train_*`, `seed*`, `*.config.*`, `*.spec.*` 경로는 유틸리티로 분류해 보호합니다.
4. **부분 심볼 공유 & 고밀도 대형 파일 보호:** 단 1개의 상수·설정 로더 함수라도 외부에서 참조 중인 파일(예: `billing.py`)은 삭제 대상에서 제외하며, 600줄+ 대형 파일(`GH-05`)은 기계적 분할 시 순환 참조 위험이 크므로 출시 직전 패치 지시서에서 분할을 금지합니다.

### 5-2. 단일 리포트 내 2버튼 물리 분리형 프롬프트 규격
리포트 화면에서 수정 프롬프트 복사 버튼을 아래 두 개로 완전히 분리합니다.

1. **`[🚨 1단계: 출시 필수 보안·버그 패치 복사]` (`release` 축 실패 항목 전용 — 기본 전면 노출)**
   * **강제 포함 가드레일 헤더:**
     * `rm`, `rm -rf`, `unlink`, `find -delete`, `git clean`, DB 볼륨/테이블 삭제 명령 절대 금지
     * 자동 탐지된 `DO_NOT_TOUCH` 보호 자산 목록 명시 및 수정·이동·분할 금지
     * 지목된 결함 외 고아 파일 청소, 대형 파일 분할, 스타일 리팩토링 금지(Scope Lock)
     * 패치 전후 빌드/타입체크 명령(`npm run build`, `pytest` 등) 통과 검증 및 `git status`로 보호 파일 무결성 확인
   * **스택 맞춤 드롭인 스니펫 동봉:** 감지된 스택(`Next.js`, `Vite`, `Vercel`, `Supabase`)에 맞춰 즉시 붙여넣을 수 있는 보안 헤더 설정(`next.config.ts` / `vercel.json`), `Supabase RLS SQL 정책 템플릿`, 개인정보 동의 체크박스 스니펫을 각 이슈 하단 아코디언과 프롬프트에 정확한 셀렉터·파일 힌트와 함께 제공합니다.
2. **`[🧹 2단계: 선택적 코드 다이어트 조사 복사]` (`hygiene` 축 전용 — 하단 접이식 분리)**
   * 즉시 삭제를 지시하지 않고 ① `git grep`으로 동적 경로·인프라 참조 여부를 전수 조사해 `[격리 가능 / 보존 필수]` 표를 먼저 출력하고 사용자 승인을 받을 것, ② 승인된 파일도 `rm` 대신 반드시 `_trash_quarantine/YYYYMMDD/` 폴더로 `git mv` 소프트 이동한 뒤 빌드를 재검증할 것을 강제합니다.

---

## 6. 웹사이트 단독 바이럴 · 관전 · 재방문 UX 아키텍처 (Step B)

엔지니어 모드를 걷어낸 **직관적 단일 통합 리포트 UI** 기조를 유지하면서, 유저가 스스로 공유하고 최소 2회 이상 재방문하게 만드는 5대 웹 전용 기능입니다.

### 6-1. 가짜 타이머를 대체하는 실시간 SSE 저승사자 검문 생중계
* **백엔드:** `GET /api/scan/stream` (`StreamingResponse(media_type="text/event-stream")`, `X-Accel-Buffering: no`, `Cache-Control: no-cache`) 엔드포인트를 통해 Stage 1~4의 실제 진행 이벤트를 실시간 푸시합니다.
* **프론트 연출:** 12~15초 대기 동안 꼬마 저승사자 애니메이션과 함께 *"결제창 잠그고 광클 5연타 꽂는 중..."* → *"OS 다크모드 불 끄고 글씨 증발 확인 중..."* → *"번들 시크릿·뒷문 탈탈 터는 중..."* 체크마크가 실시간으로 채워져 대기 이탈을 막고 판정 신뢰도를 높입니다.

### 6-2. Vite CSR 한계를 돌파하는 크롤러 분기 동적 OG 퍼머링크 (`/r/{scan_id}`) + 자폭 방지 마스킹
* **FastAPI `<head>` 메타 치환:** 프론트엔드가 Vite 6 CSR 구조이므로 카카오톡(`kakaotalk-scrap`)·디스코드·X·스레드 봇이 `/r/{scan_id}`를 스크랩할 때 빈 기본 썸네일이 뜨지 않도록, FastAPI가 `/r/{scan_id}` HTML 응답 시 `<head>`의 `og:title`, `og:description`, `og:image`(`https://` 절대경로, `1200×630` PNG/JPEG, **300KB 이하**), `twitter:card="summary_large_image"`를 해당 리포트 카드 이미지로 즉시 치환해 반환합니다.
* **자폭 방지 자동 마스킹 (필수 보안):** 유저가 SNS에 자랑삼아 올린 공개 퍼머링크(`/r/{scan_id}`)와 OG 이미지에는 **실제 노출된 시크릿 프리픽스, 열린 DB 테이블명, 취약한 엔드포인트 URL, 상세 파일 경로를 자동 마스킹**(*"민감 DB 테이블 비인증 노출 1건"*, *"서버 시크릿 키 번들 혼입 1건"*)하여 해커의 표적이 되지 않게 보호합니다. 원본 상세 증거와 복붙 프롬프트는 스캔을 실행한 본인 세션 토큰(`owner_token`) 보유자에게만 열립니다.

### 6-3. 단일 리포트 내 시각적 참사 프리뷰 (글자 대신 눈으로 설득)
* **카톡·디스코드·X 공유 참사 실물 목업 (`GR-01` 연동):** OG 누락·상대경로·용량 초과 시 점수만 깎지 않고 실제 카카오톡 말풍선과 디스코드 임베드 목업 안에 현재 사이트 링크가 어떻게 엑박이나 빈 박스로 깨져 보이는지 그대로 렌더링해 보여줍니다.
* **일일 방문자 슬라이더 요금 누수 계산기 (`LK-01/02/08` 연동):** `[일 방문자 100명 ↔ 10,000명]` 슬라이더 조작 시 중복 API 호출과 비만 에셋이 월 몇 GB 트래픽과 몇만 건의 초과 API 호출을 유발하는지 실시간 환산해 보여줍니다.

### 6-4. 30분 캐시를 깨는 즉시 재검문 (`?force=true`) & `Before → After` 환골탈태 카드
* 유저가 `[🚨 1단계 필수 패치 복사]` 버튼을 클릭하면 리포트 하단에 **`[수리 완료! 캐시 무시하고 즉시 재검문 받기]`** 버튼(`POST /api/scan?force=true&prev_id={scan_id}`, 일일 무료 한도 내 차감)이 활성화됩니다.
* 재검문에서 점수가 상승하면 **`34점 배포 차단 즉사 ➔ 94점 상용 출시 가능 A+ (+60점 수혈 완료 · 치명 결함 2건 박멸)`** 형태의 **Before → After 듀얼 비교 OG 카드**를 자동 생성해 커뮤니티 공유 전환율을 극대화합니다.

### 6-5. 랜딩 0초 샘플 3종 · 30일 만료 생존 배지 · 명예의 전당 플라이휠
1. **랜딩 1클릭 캐시 샘플 3종 (서버 비용 0원):** 입력창 바로 아래에 DB 고정 캐시된 3개 샘플 버튼(**💀 `22점 로컬 PC 봉인` 데모**, **🩸 `64점 해커톤 마감 직전` 앱**, **🏆 `96점 상용 프로덕션 S` 레퍼런스**)을 두어 URL이 없는 첫 방문자도 0.1초 만에 리포트 매력을 체험하게 합니다.
2. **30일 유효기간 동적 생존 배지 (`GET /api/badge/{domain}.svg`):** 90점 이상(`A+` / `S`) 달성 시 GitHub README와 서비스 푸터에 부착 가능한 인증 배지를 발급하되, 최근 통과일로부터 **30일이 지나면 `Recheck Needed` 상태로 자동 전환**해 매달 정기 재방문을 유도합니다.
3. **살아남은 서비스 쇼케이스 & MCP 대기자 훅:** 90점+ 통과 유저가 동의하면 메인 하단 **[살아남은 앱 쇼케이스(Hall of Survivors)]**에 도메인·한줄소개를 무료 등재해 초기 홍보 트래픽과 백링크를 제공하고(유저가 90점을 넘길 때까지 반복 수리하게 만드는 자발적 동기), `대문 경비실만 합격 (로그인 내부 미검증)` 판정이 뜬 리포트에는 **"로그인 뒤 화면·Private 레포 검문용 로컬 MCP(v2) 알림 신청"** 1줄 입력창을 노출해 차기 유료 전환 리드를 수집합니다.

---

## 7. 구현 우선순위 체크리스트 (Antigravity 순차 실행용)

* **[완료/검증] Step 0 (`v2.1 Core Hotfix`):** `ScanPolicy` 분리, 1.1초 지연 쓰기 인터셉트(`CR-01/05` 오탐 제거), `SKIPPED_BUDGET` 커버리지 재정규화, 10단계 티어 상한 캡 우선순위 체인 적용 및 단위 테스트 5종 통과.
* **[즉시 실행] Step A (무해성·안전 프롬프트·인프라 마감):**
  1. `context.route_web_socket()` 능동 구간 웹소켓 송신 차단 + 매 리다이렉트 홉 사설 IP 검증(`max_redirects=0`).
  2. 상주 Chromium 컨텍스트 풀링(`--disable-dev-shm-usage`), `SQLite WAL`, GitHub PAT `git/trees?recursive=1` + `raw` CDN 패치 최적화.
  3. `GH-02` 4단계 보호 자산 필터 + `hero_patch.py` 1단계(출시 필수·삭제 금지)/2단계(`_trash_quarantine` 소프트 이동) 분리 프롬프트 및 스택별 방어 스니펫 적용.
  4. 누락 고가치 체크 보강: `LK-07` 런타임 패시브 PII 감지, `LK-11` `"use server"` 인증 누락, `GH-06` 로컬 CVE 매칭, `LG-01` 더미 폼·로그인 폼 분리, `GR-01` 절대경로/`SVG` 경고.
* **[연속 실행] Step B (바이럴·관전·재방문 UX 장착):**
  1. FastAPI SSE 실시간 저승사자 검문 중계(`GET /api/scan/stream`) 연동.
  2. `/r/{scan_id}` 크롤러 분기 동적 OG `<head>` 치환 + 공개 링크 민감 증거 자동 마스킹(`owner_token` 분리).
  3. 리포트 내 카톡·디스코드 공유 깨짐 실물 프리뷰 & 방문자 슬라이더 요금 계산기 위젯 추가.
  4. `force=true&prev_id=` 캐시 우회 재검문 및 `Before → After` 역전 비교 카드 합성기, 랜딩 샘플 3종, 30일 만료 SVG 배지 & 쇼케이스 보드 오픈.