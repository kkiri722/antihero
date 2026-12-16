# Anti-Hero v2.1 Core Hotfix Specification (Antigravity 작업 지시서)

## 0. 작업 목적 및 범위 (Strict Scope)
본 작업은 **Anti-Hero v2 판정 엔진의 점수와 등급을 왜곡하는 1순위 구조적 결함 2곳**만 정밀 타격하여 패치하는 코어 핫픽스입니다.
* **수정 대상 1 (`browser_runner` / 런타임 인터셉트 계층):** 쓰기 요청 즉시 `200 mock` 반환으로 인해 정상 앱이 `CR-01`(광클 치명) 및 `CR-05`(응답 스키마 에러 치명) 오탐으로 즉사하는 문제 해결 + 예산 관리 실행 순서 고정 + 추후 로컬 MCP 겸용 `ScanPolicy` 주입 구조 도입
* **수정 대상 2 (`grader` / 채점·정규화·티어 캡 계층):** `skipped` 검사가 0점 감점(자동 통과)으로 우회되는 수식 구멍 차단 + 모드별 정규화 공식 확정 + 10단계 티어 상한 캡(Ceiling Cap) 사각지대 잠금
* **주의사항 (Out of Scope):** 새로운 검문 항목을 신설하거나 UI 디자인을 변경하지 마십시오. 기존 32개 검문 항목(핵심 27 + 디자인 5)의 골격을 유지한 채 아래 명시된 판정 코어 로직만 정확히 패치하고 단위 테스트로 검증하십시오.

---

## 1. 아키텍처 선행 작업: `ScanPolicy` 설정 객체 분리
향후 로컬 MCP(`antihero-mcp`)와 공개 웹 스캐너가 동일한 판정 코어를 공유할 수 있도록, 하드코딩된 웹 안전 가드레일을 `ScanPolicy` 데이터 클래스(또는 Pydantic 모델)로 분리해 엔진 진입점에 주입하십시오.

```python
from dataclasses import dataclass
from typing import Optional

@dataclass(frozen=True)
class ScanPolicy:
    mode: str = "public_web"          # "public_web" | "local_mcp"
    allow_private_ip: bool = False    # local_mcp에서만 localhost / 127.0.0.1 허용
    block_writes: bool = True         # local_mcp에서 개발자 승인 시에만 False 허용
    write_mock_delay_ms: int = 1100   # CR-01 로딩 잠금 검증용 가상 네트워크 지연
    max_duration_sec: float = 15.0    # 하드 타임아웃 예산
    max_transfer_mb: float = 15.0     # 누적 네트워크 전송 상한
    storage_state_path: Optional[str] = None  # 로그인 세션 주입 경로 (MCP 전용)
```

* 기본값은 항상 `PUBLIC_WEB_POLICY = ScanPolicy()`로 동작해야 하며, 엔진 내부에서 전역 상수를 직접 참조하던 부분을 `policy.*` 참조로 치환하십시오.

---

## 2. [영역 1] `browser_runner.py` (네트워크 인터셉트 & 실행 파이프라인 패치)

### 2-1. 2단계(Two-Phase) 쓰기 요청 인터셉트 및 가상 지연 주입 (`CR-01`, `CR-05` 오탐 제거)
**현재 버그 원인:**
1. 모든 `POST/PUT/PATCH/DELETE` 요청을 지연 시간(0ms) 없이 즉시 `200 OK` 빈 `{}`로 반환하면, `try { setLoading(true); await fetch(...); } finally { setLoading(false); }`로 정상 구현된 버튼조차 5ms 만에 잠금이 풀려 150ms 간격의 2~5번째 클릭이 모두 발사됨 → 정상 앱이 `CR-01` 치명(-14점, 최대 39점 캡) 오탐으로 즉사함.
2. 초기 로드 중 발생하는 읽기 목적의 `POST`(GraphQL `query`, 검색 조회 등)까지 막히고, 프론트엔드가 예상한 JSON 스키마 대신 `{}`나 깨진 RSC 페이로드를 받아 가짜 `TypeError`(`pageerror`)가 발생함 → `CR-05` 치명(-14점) 오탐 유발.

**필수 구현 명세 (`context.route` 레벨 적용):**

1. **스캔 단계 플래그(`scan_phase`) 운용:**
   * `PASSIVE_LOAD` (초기 접속 ~ 패시브 관찰 구간) vs `ACTIVE_ATTACK` (`CR-01`, `CR-02`, `CR-05` 능동 조작 구간)으로 상태를 구분하십시오.
2. **읽기 전용 `POST` 예외 허용 (`PASSIVE_LOAD` 구간 한정):**
   * `PASSIVE_LOAD` 단계에서 들어오는 `POST` 요청 중 아래 조건을 만족하는 **순수 조회성 요청만 실제 서버 통과(`route.continue_()`)**를 허용하십시오(단, SSRF IP 검증은 동일하게 통과해야 함):
     * URL 경로가 `/graphql`이거나 요청 JSON 바디에 `"query"` 키가 존재하며 `"mutation"` 문자열이 포함되지 않은 GraphQL 조회 요청
     * 분석/텔레메트리 비콘(Google Analytics, PostHog, Sentry, Vercel Analytics, Clarity 등 알려진 분석 도메인) — 단, 분석 비콘은 `CR-01` 쓰기 카운트에서 항상 제외
   * 그 외 상태 변경 가능성이 있는 `POST/PUT/PATCH/DELETE`는 `PASSIVE_LOAD`에서도 차단합니다.
3. **`ACTIVE_ATTACK` 구간 쓰기 가로채기 규칙 (핵심):**
   * `policy.block_writes == True`일 때 모든 `POST/PUT/PATCH/DELETE` 요청을 가로채고 `intercepted_writes` 로그에 `(timestamp, method, normalized_url, body_hash, initiator_step)`을 기록합니다.
   * **가상 지연(Artificial Latency) 강제 주입:** 가로챈 쓰기 요청을 즉시 반환하지 말고 **`await asyncio.sleep(policy.write_mock_delay_ms / 1000.0)` (기본 `1.1초`) 대기 후 응답**하십시오.
     * `0.15초 × 5회 = 0.75초` 광클 윈도우 동안 첫 번째 요청이 `pending(in-flight)` 상태로 유지되므로, 로딩 잠금(`disabled` / `aria-busy` / in-flight ref guard)을 제대로 구현한 앱은 쓰기 요청이 정확히 **1회**만 기록되어 정상 통과합니다. 로딩 잠금이 없는 앱만 **2회 이상** 기록되어 `CR-01` 치명으로 정확히 적발됩니다.
   * **가짜 `pageerror` 방지용 안전 응답 포맷 & 에러 마스킹:**
     * 가로챈 요청에 빈 `200 {}`을 주면 프론트엔드 후속 렌더링(`res.user.id` 등)이나 Next.js Server Actions(`Next-Action` 헤더 포함 요청) 파서가 깨집니다.
     * 가로챈 쓰기 요청에는 HTTP **`429 Too Many Requests`** (헤더: `Content-Type: application/json`, `X-AntiHero-Mock: blocked-write`, 바디: `{"ok": false, "error": "ANTIHERO_WRITE_BLOCKED", "message": "Write blocked by Anti-Hero safety guard"}`)를 반환하십시오.
     * **중요 (`CR-01`/`CR-05` 에러 집계 보호):** 인터셉터가 `X-AntiHero-Mock: blocked-write`로 차단 응답을 보낸 직후 **300ms 이내**에 발생한 `console.error`나 네트워크 실패 로그, 또는 에러 메시지에 `ANTIHERO_WRITE_BLOCKED` / `Unexpected token` (Next-Action 스트림 차단 여파)이 포함된 예외는 **Anti-Hero 가드레일이 인위적으로 만든 에러이므로 `CR-02`/`CR-05`의 `pageerror`·`console.error` 감점 집계에서 반드시 제외**하십시오. (클릭 즉시 동기적으로 터지거나 입력 주입 중 터지는 진짜 앱 크래시만 집계)

### 2-2. 15초 / 15MB 하드 리밋 내 실행 순서 강제 고정
무거운 사이트가 핵심 보안·안정성 검사를 `skipped`로 회피하지 못하도록 실행 파이프라인 순서를 아래 4단계로 고정하십시오.

1. **Stage 1 (0ms 추가 네트워크 · 패시브 즉시 판정):** 초기 로드 중 수집된 응답 헤더·번들·DOM 기반 검사 (`LK-01`, `LK-02`, `LK-03`, `LK-05`, `LK-06`, `CR-03`, `CR-04`, `BN-01`, `BN-02`, `SL-01~05`, `LG-01`)
2. **Stage 2 (경량 단일 HTTP 프로빙):** `LK-04`(/.env, /.git/HEAD), `LK-09`(/admin), `GR-01`(Raw OG), `GR-02`(robots.txt/404)
3. **Stage 3 (능동 인터랙션 · `ACTIVE_ATTACK` 전환):** `CR-05`(정상 시맨틱 입력 1회 + 위젯 조작) → `CR-01`(1.1초 지연 mock 광클 5회) → `CR-02`(입력 폭탄 주입)
   * *순서 이유:* `CR-02` 입력 폭탄이 DOM이나 폼 상태를 오염시킬 수 있으므로 반드시 `CR-05`(정상 사용)와 `CR-01`(광클)을 먼저 실행한 뒤 마지막에 `CR-02`를 실행하십시오.
4. **Stage 4 (고비용 격리 컨텍스트 · 잔여 예산 3.5초 이상일 때만 실행):** `BN-03`(Slow 4G 콜드 캐시 FCP) 및 `BN-04`(OS 다크모드 전환 명도비). 예산 부족 시 Stage 4부터 우선 `skipped` 처리합니다.

### 2-3. 런타임 고위험 오탐 핀셋 보정 3건 (함께 반영)
1. **`LK-03` 단순 소스맵 노출 등급 분리:**
   * `.js.map`이 `200 OK`(유효 JSON `"version": 3`)로 열리더라도, 내부 `sourcesContent` 스캔에서 실제 시크릿 패턴이 검출된 경우에만 `치명 (-18)`을 부여하십시오.
   * 시크릿이 없는 단순 소스맵 노출은 URL 단독 모드에서는 `경고 (-7)`, 퍼블릭 GitHub 레포가 함께 입력된 정밀분석 모드에서는 `hygiene (-1, 참고)`로 분기하십시오.
2. **`LK-05` Next.js App Router RSC 페이로드 스캔 추가:**
   * 구형 `__NEXT_DATA__`뿐만 아니라 인라인 `<script>` 내부의 `self.__next_f.push(...)` 스트림 문자열 전체를 디코딩하여 서버 전용 시크릿(`sk_live_`, `sk-proj-`, `sk-ant-`, `service_role`, `sb_secret_` 등) 직렬화 여부를 검사하십시오.
3. **`LK-09` 비로그인 `/admin` SPA HTML 폴백 오탐 차단:**
   * `/admin` 요청이 `200 OK`를 반환하더라도 루트(`/`) 응답 HTML과 골격(스크립트 번들 해시 및 `<div id="root">` 등 빈 셸)이 동일한 **SPA Fallback 응답**이거나, 렌더링 1.5초 후 실제 URL이 `/login`·`/signin`·`/`으로 리다이렉트되거나 화면에 로그인 폼만 렌더링된 경우에는 정상 방어로 판정(`PASS`)하십시오.

---

## 3. [영역 2] `grader.py` (채점 수식 · `skipped` 재정규화 · 티어 캡 패치)

### 3-1. 항목 총수 정합성 및 기둥(Pillar) 가중치 매핑
전체 검문 항목 코드 레지스트리를 **총 32개(핵심 27개 + 디자인·개성 5개)**로 명확히 일치시키고, 각 항목에 `base_risk_weight`(예산 커버리지 계산용 기본 위험 가중치)와 `axis`(`release` vs `hygiene`)를 부여하십시오.

| 기둥 코드 | 포함 항목 | 정밀분석 (`url+gh`) | URL 단독 (`url`) | GitHub 단독 (`gh`) | 기준 단위 만점 |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `LEAK` (보안·요금) | `LK-01` ~ `LK-10` (런타임 8 + 코드 2) | **30** | **35** | **60** (`LK-07,08` + 코드시크릿) | 25점 기준 |
| `CRASH` (안정성) | `CR-01` ~ `CR-05` (5개) | **25** | **30** | — (0) | 25점 기준 |
| `BOUNCE` (속도·UX·법적) | `BN-01~04`, `GR-01~02`, `LG-01` (7개) | **20** | **25** | — (0) | 25점 기준 |
| `REPO` (소스·정리) | `GH-01` ~ `GH-05` (5개) | **15** | — (0) | **40** | 25점 기준 (`release` + `hygiene`) |
| `SLOP` (디자인·개성) | `SL-01` ~ `SL-05` (5개) | **10** | **10** | — (0) | 10점 직접 산출 (기본 6점) |
| **합계** | **총 32개 항목** | **100** | **100** | **100** | **100점 만점** |

*(참고: `GH-04` 중 주석 `TODO/Lorem`은 `hygiene (-1)`을 유지하되, 환경변수 fallback 없이 프로덕션 클라이언트 요청 코드 `fetch/axios/WebSocket`에 박힌 `localhost` / `127.0.0.1` 하드코딩은 배포 즉시 장애를 유발하므로 `release 경고 (-7)`로 분리 판정하십시오.)*

### 3-2. 기둥별 점수 환산 공식 및 `skipped` 재정규화 (0점 감점 우회 차단)

1. **개별 검문 상태(`CheckStatus`) 엄격 분리:**
   * `PASS` (검문 완료·이상 없음)
   * `FAIL` (검문 완료·감점 발생: `severity` = `critical` | `warning` | `hygiene`)
   * `NOT_APPLICABLE` (사이트 성격상 해당 없음 — 예: 폼이 없는 정적 페이지의 `LG-01`. 커버리지 패널티 없음)
   * `SKIPPED_BUDGET` (15초/15MB 하드 리밋 초과로 미실행 — **자동 만점 통과 금지**)

2. **기둥 점수($S_p$) 산출 수식 (`LEAK`, `CRASH`, `BOUNCE`, `REPO` 공통):**
   * 각 항목 $i$의 최대 가능 감점 크기를 $M_i$ (예: `CR-01`은 14, `BN-03`은 7), 실제 발생한 감점을 $D_i \ge 0$라 합니다.
   * 기둥 $p$ 내에서 실제 실행 완료된 항목 집합(`PASS` $\cup$ `FAIL`)을 $E_p$, 예산 초과로 생략된 항목 집합(`SKIPPED_BUDGET`)을 $K_p$라 할 때, **기둥 커버리지 비율($C_p$)**을 다음과 같이 계산합니다:
     $$C_p = \frac{\sum_{i \in E_p} M_i}{\sum_{i \in E_p \cup K_p} M_i}$$
     *(분모가 0인 경우 $C_p = 1.0$, `NOT_APPLICABLE` 항목은 분자·분모에서 모두 제외)*
   * 실행된 항목들의 25점 기준 원점수($R_p$)에 기둥 하한선(0점 Floor — 한 기둥의 초과 감점이 다른 기둥 점수를 침범하지 못함)을 적용하고, `SKIPPED_BUDGET` 발생 시 커버리지 비례 보정을 적용합니다:
     $$R_p = \max\left(0,\; 25 - \frac{\sum_{i \in E_p} D_i}{C_p}\right)$$
   * 모드별 기둥 가중치 $W_p$를 곱해 최종 기둥 점수를 산출합니다:
     $$S_p = R_p \times \frac{W_p}{25}$$
   * *수식 효과:* 실행된 검사들에서 감점이 있었다면 생략된 검사에서도 동일 비율의 결함 밀도가 있을 것으로 추정($1 / C_p$ 스케일링)하여 느린 사이트가 `skipped`로 점수를 이득 보는 현상을 수학적으로 차단합니다. 만약 실행된 검사가 모두 감점 0(`PASS`)이더라도 아래 **3-3의 커버리지 안전 캡**이 과대 인증을 막아줍니다.

3. **디자인·개성 기둥($S_{\text{SLOP}}$) 산출 수식:**
   * 기본 점수 `6.0`에서 시작하여 감점(`SL-01~04`, 최대 `-6.0`)과 가산점(`SL-05`, 최대 `+4.0`)을 합산한 뒤 클램핑합니다:
     $$S_{\text{SLOP}} = \min\left(10.0,\; \max\left(0.0,\; 6.0 - D_{\text{slop}} + B_{\text{slop}}\right)\right)$$

4. **원총점($S_{\text{raw}}$) 합산:**
   * $S_{\text{raw}} = \text{round}\left(\sum_p S_p, 1\right)$ 계산 후 아래 **안전 상한 캡(Ceiling Cap)**을 순서대로 적용해 최종 점수 $S_{\text{final}} = \lfloor \min(S_{\text{raw}}, \text{Cap}) + 0.5 \rfloor$ (정수 반올림, 단 캡 초과 절대 불가)을 확정합니다.

### 3-3. 안전 상한 캡(Ceiling Cap) 우선순위 체인 (모순 및 사각지대 완전 제거)

여러 조건이 동시에 걸릴 경우 **가장 낮은 상한 캡(`min`)이 항상 이기도록** 아래 우선순위 체인을 위에서 아래로 모두 평가하십시오.

| 우선순위 | 트리거 조건 | 적용 점수 상한 (Cap) | 강제 티어 / 예외 라벨 | 패치 이유 (해결하는 구멍) |
| :---: | :--- | :---: | :--- | :--- |
| **1** | **보안 치명 1건+** (`LEAK` 기둥 내 `critical` **또는 `GH-01` 레포 시크릿 유출**) | **최대 24점** | `로컬 PC 봉인 · 긴급 대피` (0~24) | `GH-01`이 `REPO` 기둥 소속이라 24점 보안 치명 캡에서 빠져나가던 구멍 차단 |
| **2** | **안정성 치명 1건+** (`CRASH` 기둥 내 `critical` 1건 이상, 보안 치명 0건) | **최대 39점** | `배포 차단 · 즉사` (25~39, 하한 25 보장 아님) | 크래시·중복 결제 존재 시 40점 이상 진입 원천 차단 |
| **3** | **치명 0건이나 다수 경고 누적으로 $S_{\text{raw}} \le 39$** | **최소 40점 하한 보정** (`max(40, S_raw)`) | `응급실 직행 D` (40~49) | 치명 결함이 0건인데 경고 누적만으로 `배포 차단 즉사(치명 전용 티어)`로 잘못 떨어지는 경계 충돌 해결 |
| **4** | **예산 초과 `SKIPPED_BUDGET`으로 전체 유효 커버리지 $C_{\text{total}} < 0.80$** (또는 Stage 3 능동 검사 전체 생략) | **최대 77점** | `지인 단톡방 베타급 B (일부 검문 생략)` | 15초/15MB 초과로 핵심 검사를 건너뛴 사이트가 `A`·`S` 등급을 받는 우회 차단 |
| **5** | **실서비스 경고(`release` 축 `warning`) 1건+** | **최대 89점** | 최대 `출시 직전 A` (85~89) | 경고가 남았는데 90점 이상(`상용 출시 가능 A+`)으로 합격 처리되는 모순 차단 |
| **6** | **정리 참고(`hygiene` 축) 1건+** (치명 0 · 경고 0) | **최대 95점** | 최대 `상용 출시 가능 A+` (90~95) | `hygiene -1점` + 디자인 만점(`+4점`)으로 99점이 되어 `S등급(정리 참고 0 필수)` 조건과 충돌하던 수식 모순 해결 |
| **7** | **GitHub 정적 코드 단독 모드 (`mode == "gh"`)** | 점수 유지하되 **라벨 분리** | 90점+ 달성 시에도 `상용 프로덕션 S` 대신 **`정적 코드 검문 S/A+ (런타임 URL 미검증)`** 전용 배지 강제 | 배포 URL·모바일·실제 헤더를 한 번도 안 보고 "즉시 상용 배포 가능"을 인증해 주던 과대평가 차단 |

*(기존 예외 티어 2종 — ① 적용 가능 검사가 8건 이하인 빈 정적 페이지 `디지털 명함 · 티저 전단지급`, ② 초기 접속 시 강제 로그인 리다이렉트 또는 `<main>` 면적 80%+ 단일 인증 폼인 `대문 경비실만 합격 (내부 미검증)` — 은 치명 결함(1·2순위)이 없을 때만 티어 라벨 오버라이드로 동작하게 유지하십시오.)*

---

## 4. 필수 검증 시나리오 (Acceptance Tests)
패치 완료 후 아래 5개 단위/통합 테스트 케이스를 작성하여 모두 통과(`pytest`)하는지 확인하십시오.

1. **`test_cr01_proper_loading_lock_passes`:**
   * 클릭 시 버튼을 `disabled` 처리하고 `fetch('/api/pay', {method: 'POST'})` 응답이 올 때까지 잠금을 유지했다가 `finally`에서 해제하는 모의 HTML 페이지 생성.
   * `0.15s` 간격 5회 클릭 시 1.1초 가상 지연 mock 덕분에 쓰기 요청이 정확히 `1회`만 인터셉트되고 `CR-01 == PASS`, `CR-05 == PASS`(429 mock 에러 마스킹 작동)가 나오는지 검증.
2. **`test_cr01_no_debounce_fails_critical`:**
   * 로딩 잠금이 없는 제출 버튼 페이지에서 5회 광클 시 쓰기 요청이 `5회` 기록되고 `CR-01 == FAIL (critical, -14)`, 최종 점수가 **39점 이하(`배포 차단 · 즉사`)**로 캡핑되는지 검증.
3. **`test_gh01_triggers_24_point_security_cap`:**
   * 런타임 URL은 완벽(100점 수준)하나 연결된 GitHub 레포에 `.env` 시크릿(`GH-01`)이 커밋된 경우, 최종 점수가 **24점 이하(`로컬 PC 봉인 · 긴급 대피`)**로 강제 캡핑되는지 검증.
4. **`test_hygiene_cannot_enter_s_tier`:**
   * 치명 0, 경고 0, 디자인 10점 만점이고 `GH-02`(`hygiene -1`) 1건만 존재하는 정밀분석 케이스에서 원점수가 99점이더라도 최종 점수가 **95점(`상용 출시 가능 A+`)**으로 캡핑되는지 검증.
5. **`test_skipped_budget_cannot_cheat_score`:**
   * Stage 3·4 검사가 타임아웃으로 `SKIPPED_BUDGET` 처리되어 전체 커버리지 $C_{\text{total}} = 0.65$인 케이스에서 실행된 검사가 모두 `PASS`여도 최종 점수가 **77점 이하(`B 등급`)**로 제한되는지 검증.