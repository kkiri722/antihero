# Anti-Hero: LLM 0% 결정론적 실사용 기능 검증(Happy-Path) 설계서

## 1. 목적 및 배경
기존 `mod_crash.py`의 `CR-01`(광클)과 `CR-02`(입력 폭탄)는 앱을 망가뜨리는 **파괴 테스트(Destructive / Edge-case)**에 초점을 맞추고 있습니다. 하지만 바이브코딩 앱에서는 극단적 입력보다 **정상적인 사용 흐름 자체가 동작하지 않는 결함(껍데기 버튼, 계산 로직 에러, 필터 무반응, 폼 유효성 버그)**이 훨씬 빈번합니다.

본 문서는 **LLM API 호출 0회**, **추가 소요 시간 1.5~2.5초 이내**, **무해성(쓰기 요청 차단) 100% 준수** 조건 아래 Playwright + Python 룰 엔진만으로 실제 기능을 "정상 유저처럼 써보고" 검증하는 설계를 정의합니다.

---

## 2. 핵심 설계 원칙 (가드레일)

1. **LLM 0% & 100% 결정론적 판정:** DOM 속성, HTML5 Constraint Validation, `MutationObserver` 기반 DOM Diff, 네트워크 이벤트만으로 통과/실패를 판정합니다.
2. **무해성 유지 (`context.route` 전역 차단):** 쓰기 요청(`POST/PUT/DELETE/PATCH`)과 결제 도메인은 브라우저 문턱에서 계속 차단합니다. 따라서 공개 웹(v1)에서는 다음 3가지 범위에 집중합니다.
   * **클라이언트 완결형 기능:** 계산기, 정산기, 변환기, 필터링 대시보드, 로컬 상태 앱
   * **GET 기반 탐색 기능:** 검색, 탭 전환, 정렬/필터, 아코디언, 페이지네이션
   * **1단계 정상 폼 제출:** 정상 값 입력 → HTML5 유효성 통과 → 제출 클릭 시 의도한 쓰기 요청 발사 또는 정상 UI 반응 확인
3. **실행 순서 격리:** `CR-02`(5,000자 입력 폭탄)가 DOM 상태를 오염시키기 **전**에 실행해야 합니다.
   * 권장 순서: `비파괴 정적 검사(BN-02, SL, CR-03, LK)` → **`실사용 기능 검증(Happy-Path)`** → `파괴 검사(CR-01, CR-02)` → `모바일(BN-01)` → `저속망(BN-03)`
4. **시간 예산 상한:** 총 잔여 시간이 `4.5초` 미만이면 자동 생략(Circuit Breaker)하며, 정상 실행 시 최대 `2.5초`를 넘지 않도록 하드 타임아웃을 겁니다.

---

## 3. 3대 결정론적 실사용 검증 모듈

### 모듈 A. 시맨틱 정상 입력기 (Semantic Happy-Path Filler)
`<form>` 내부 또는 주요 입력 영역의 가시적 `input` / `textarea` / `select`를 스캔하여, 쓰레기 값이 아닌 **필드 맥락에 맞는 정상 더미 값**을 채워 넣습니다.

#### 1) 필드 분류 규칙 (우선순위 순)
요소의 `type`, `autocomplete`, `name`, `id`, `placeholder`, `aria-label`, 연결된 `<label>` 텍스트를 소문자로 결합(`meta`)하여 매칭합니다.

| 우선순위 | 매칭 조건 (`type` 또는 `meta` 키워드) | 주입할 정상 더미 값 | 비고 |
| :--- | :--- | :--- | :--- |
| 1 | `type="email"` / `email`, `이메일` | `antihero.test@example.com` | RFC 유효 포맷 |
| 2 | `type="tel"` / `phone`, `tel`, `전화`, `휴대폰`, `연락처` | `010-1234-5678` | `pattern`에 하이픈 금지 시 `01012345678` |
| 3 | `type="url"` / `url`, `website`, `링크`, `주소` | `https://example.com` | |
| 4 | `type="date"` / `date`, `날짜`, `생년월일` | 오늘 날짜 (`YYYY-MM-DD`) | `min`/`max` 범위 내 보정 |
| 5 | `type="number"` / `price`, `amount`, `원`, `금액`, `가격` | `10000` | `min`/`max`/`step` 속성 준수 |
| 6 | `type="number"` / `count`, `people`, `인원`, `수량`, `명` | `3` | `min`/`max` 범위 내 보정 |
| 7 | `type="search"` / `search`, `검색`, `query` | 페이지 본문(`h1`, `h2`, `li`)에서 추출한 2~6자 실존 단어 1개 | 실제 검색 결과가 나오도록 유도 |
| 8 | `type="password"` / `password`, `비밀번호` | `TestPass1234!` | 대소문자+숫자+특수문자 충족 |
| 9 | `type="checkbox"` (필수 동의 등 `required`) | `check()` 체크 처리 | |
| 10 | `<select>` | 첫 번째 `disabled`가 아닌 유효 `<option>` 선택 | 플레이스홀더(`value=""`) 제외 |
| 11 | 그 외 일반 `text` / `textarea` | `테스트 항목` | `minlength`/`maxlength` 준수 |

#### 2) 정상 제출 및 반응 판정
1. 채운 뒤 `form.checkValidity()` 확인 (정상 값을 넣었는데도 실패하면 과도한 정규식/유효성 버그 힌트로 기록).
2. 해당 폼의 제출 버튼(또는 가장 가까운 CTA)에 `data-ah-target="happy-submit"` 마킹 후 **1회 정상 클릭**.
3. 클릭 후 `600ms` 동안 아래 **4대 신호(Signal)** 중 하나라도 발생하는지 관찰:
   * `S1 (네트워크)`: 새 `fetch`/`xhr` 요청 또는 `context.route`가 가로챈 쓰기 요청 1건 이상
   * `S2 (라우팅)`: `location.href` / `pathname` / `hash` 변경
   * `S3 (DOM 변화)`: `MutationObserver`로 감지된 가시 텍스트 변경, 노드 추가/삭제, `aria-live` 갱신
   * `S4 (UI 상태)`: 모달/토스트/결과 영역 등장 또는 버튼 `disabled`/로딩 상태 전환
4. **판정 규칙:**
   * 클릭 직후 자사 도메인 `pageerror`(Unhandled Exception) 발생 → **`DOA` (`CR-02` 연계 또는 `FN-01`)**
   * `S1~S4` 신호가 **모두 0건** (완전 무반응) → **`BLEEDING` (`CR-05`: 껍데기/데드 CTA)**

---

### 모듈 B. 인터랙티브 위젯 순회 + DOM Diff 검증
폼이 없는 대시보드·랜딩·도구형 앱의 핵심 기능을 검증하기 위해, 화면 내 대표 인터랙션 위젯을 **최대 4개** 선별해 실제로 클릭/전환합니다.

#### 1) 대상 선별 (카테고리별 최대 1개, 총 4개 상한)
* **탭(Tab):** `[role="tab"][aria-selected="false"]` 중 첫 번째 가시 요소
* **드롭다운/셀렉트:** `<select>` 중 옵션이 2개 이상인 첫 번째 가시 요소
* **필터/토글 칩:** `[aria-pressed]`, `[role="switch"]`, 또는 필터/정렬 텍스트(`최신순`, `인기순`, `Filter`, `Sort` 등)를 가진 버튼
* **아코디언/모달 트리거:** `[aria-expanded="false"]`, `<details> > summary`

*(제외 대상: 외부 링크 `a[href^="http"]` 중 타 도메인, `mailto:`, `tel:`, 다운로드 링크, 이미 `disabled`된 요소)*

#### 2) 실행 및 판정 로직
1. 각 위젯 클릭 직전, 페이지에 경량 `MutationObserver`와 URL 스냅샷을 심습니다.
2. 위젯을 1회 조작하고 `250ms` 대기합니다.
3. **판정 규칙:**
   * 조작 중 `pageerror` 발생 → **치명 결함 (`DOA`)**
   * `aria-selected` / `aria-expanded` / URL / 네트워크 / DOM 변화가 **전부 0건**인 위젯이 1개 이상 → **데드 위젯 (`BLEEDING`, `CR-05`에 합산)**
   * 조작 후 화면에 `NaN`, `undefined`, `[object Object]`, `Infinity` 텍스트가 **새로 등장** → **클라이언트 연산/렌더링 버그 (`DOA` 또는 `BLEEDING`)**

---

### 모듈 C. 클라이언트 완결형 앱 결과 검증 (No-Backend App Check)
계산기, 1/N 정산기, 환율/단위 변환기, JSON 포매터처럼 백엔드 없이 브라우저에서 즉시 결과를 출력하는 바이브코딩 앱을 위한 특화 검증입니다.

* **동작 방식:**
  1. 모듈 A로 숫자/텍스트 입력창을 채우고 계산/변환 버튼을 누르기 **전**의 가시 텍스트 스냅샷(`beforeText`)을 캡처합니다.
  2. 실행 후 `afterText`와 차분(Diff)을 구해 **새로 나타난 텍스트 토큰**만 추출합니다.
  3. 새로 나타난 토큰 중 아래 **오염 패턴**이 포함되면 즉시 적발합니다:
     * `NaN`, `Infinity`, `-Infinity`
     * `undefined`, `null` (단독 출력)
     * `[object Object]`
     * `Invalid Date`
* **오탐 방지:** 페이지 초기 로드(`beforeText`)에 이미 존재하던 기술 블로그 본문(예: "JavaScript에서 `undefined`란...")은 차분 단계에서 자동 제외됩니다. **조작 결과로 새로 생성된 텍스트만** 검사합니다.

---

## 4. 기존 Anti-Hero 코드베이스 통합 방안

### 1) 신규 파일 추가: `backend/engine/mod_functional.py`
* `check_cr05_happy_path(page: Page, ctx: ScanContext) -> CheckFinding`
  * 모듈 A(시맨틱 입력 + 1회 정상 제출), 모듈 B(위젯 최대 4개 순회), 모듈 C(신규 출력 오염 패턴 검사)를 단일 함수로 묶어 실행합니다.
  * 총 실행 시간 상한: `asyncio.wait_for(..., timeout=2.5)`

### 2) `backend/engine/browser_runner.py` 수정 지점
* **전역 라우트 전환:** `page.route("**/*", handle_route)` → `context.route("**/*", handle_route)`로 변경하여 모든 탭과 인터랙션에서 쓰기/결제 차단을 보장합니다.
* **실행 위치:** `mod_leak.run_leak_checks` 직후, `mod_crash.check_cr01_rage_click` **직전**에 배치합니다.
  ```python
  # Happy-Path 실사용 기능 검증 (CR-02 입력 폭탄 전에 실행)
  if ctx.remaining() > 4.5:
      cr05 = await mod_functional.check_cr05_happy_path(page, ctx)
  else:
      cr05 = CheckFinding(
          code="CR-05",
          passed=True,
          severity="warning",
          title="핵심 기능 실사용(Happy-Path)",
          detail="잔여 시간 부족으로 실사용 기능 검증을 생략했습니다.",
      )
  ```

### 3) `backend/engine/grader.py` 반영
* `CR-05`를 `BLEEDING_CODES`에 추가합니다.
* 단, 실사용 조작 중 `pageerror`(Unhandled Exception)가 터진 경우에는 `severity="critical"`로 상향하거나 `DOA_CODES`에 조건부 반영할 수 있도록 `finding.severity == "critical"` 기준을 함께 체크하는 것을 권장합니다.

### 4) `backend/reporter/hero_patch.py` 반영
* `CR-05` 실패 시 증거 데이터로 **조작한 위젯/버튼의 고유 셀렉터**, **입력한 정상 더미 값**, **발생한 증상(무반응 / `NaN` 출력 / 런타임 에러)**을 함께 전달하여, Cursor/Claude Code가 해당 이벤트 핸들러(`onClick`/`onSubmit`)를 즉시 찾아 고칠 수 있게 합니다.

---

## 5. 예상 성능 비용 및 한계

| 항목 | 수치 / 내용 |
| :--- | :--- |
| **LLM 비용** | **$0** (API 호출 없음) |
| **추가 실행 시간** | 평균 `1.2s ~ 2.2s` (하드 캡 `2.5s`) |
| **잡아낼 수 있는 결함** | 껍데기 버튼(Dead CTA), 이벤트 핸들러 미연결, `NaN`/`undefined`/`Invalid Date` 계산 버그, 탭·필터 먹통, 정상 입력 시 폼 런타임 크래시 |
| **공개 웹(v1)의 한계** | 서버 응답이 필수인 다단계 플로우(로그인 후 대시보드, 결제 완료 페이지, DB 저장 후 목록 갱신)는 무해성 원칙상 1단계 쓰기 발사까지만 검증 가능 → **v2 로컬 MCP 서버**에서 본인 `localhost` 대상으로 해제 |