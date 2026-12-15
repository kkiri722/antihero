# Anti-Hero 12대 판정 기준 & 튜닝 노트

## 1. 원칙
- 12개 항목 판정은 **100% 결정론적**(Playwright + Python 룰)이며 LLM API 키 유무와 무관합니다. `GEMINI_API_KEY`는 [hero_patch.py](../backend/reporter/hero_patch.py)의 3줄 브리핑·수정 프롬프트 문구에만 영향을 줍니다.
- 원패스 스캔 순서: 데스크톱(`1440×900`) 비파괴 검사(`BN-02`, `SL-01~03`, `CR-03`, `LK-01~03`) → 파괴 검사(`CR-01`, `CR-02`) → 모바일(`390×844`) 재접속(`BN-01`) → 새 탭 Slow 3G(`BN-03`).
- 전체 하드 리밋: **15.0초**(`MAX_SCAN_SEC`), 누적 전송 **15MB**(`MAX_BYTES`) — [browser_runner.py](../backend/engine/browser_runner.py#L12-L13).

---

## 2. 12대 판정 기준표

| 코드 | 측정 방법 | 실패 기준 (현재 값) | 조정 위치 |
| :--- | :--- | :--- | :--- |
| **CR-01**<br>광클 중복 발사 | 점수 최고 CTA/제출 버튼 1개를 `0.15초` 간격 5회 클릭 | `page.route`가 가로챈 동일 쓰기 엔드포인트 `≥ 2회` | `mod_crash.py` L104 (`0.15`), L114 (`v >= 2`) |
| **CR-02**<br>입력 폭탄 & 에러 | 첫 번째 보이는 `input`/`textarea`에 공백 300·이모지·5,000자 주입 | 새 `pageerror` 또는 `console.error` `≥ 1건` | `mod_crash.py` `check_cr02_input_bomb` (`payloads`) |
| **CR-03**<br>유령 에셋 & OG | 깨진 `<img>`(`complete && naturalWidth === 0`), 4xx+ 에셋 응답, `og:title`/`og:image` 누락 및 직접 GET 확인 | 위 항목 중 `1건` 이상 적발 | `mod_crash.py` `check_cr03_assets_and_og` |
| **LK-01**<br>API 중복 호출 | 첫 요청 후 `5.5초` 내 `fetch`/`xhr`(`/api`, `/demo-api` 포함)를 `메서드+경로`별 집계 | 동일 엔드포인트 `≥ 3회` (초과분 `(n-1)×1,000` 산출) | `mod_leak.py` L35 (`5.5`), L39 (`v >= 3`) |
| **LK-02**<br>비만 에셋 폭탄 | 응답 헤더 `content-length` 기준 단일 이미지 및 총 전송량 합산 | 단일 이미지 `> 1.5MB` 또는 총량 `> 8MB` (`300KB` 초과분×1,000명 GB) | `mod_leak.py` L70–71, L79 |
| **LK-03**<br>시크릿·소스맵 | JS 번들 텍스트 정규식(`sk-`, `AIza`, `ghp_`, `service_role`, `AKIA`) + `.js.map` GET 프로브 | 키 패턴 매칭 또는 `.js.map` `200 OK` | `mod_leak.py` `SECRET_PATTERNS`, `SOURCEMAP_RE` |
| **BN-01**<br>모바일(`390px`) 넘침 | `scrollWidth > innerWidth+1`, 버튼 화면 이탈, 버튼/링크 박스 크기 측정 | 가로 스크롤·버튼 이탈·`< 44×44px` 터치 영역 중 `1건` 이상 | `mod_bounce.py` L94 (`< 44`) |
| **BN-02**<br>첫 화면 팝업 길막 | `position: fixed/sticky` & `z-index ≥ 10` 요소의 뷰포트 점유율 계산 | 화면 면적 `≥ 40%` (`0.40`) 가림 | `mod_bounce.py` L26 (`0.40`) |
| **BN-03**<br>3G 저속망 백지 | CDP Slow 3G(`latency 400ms`, `500kbps`)로 FCP 및 스켈레톤 유무 측정 | FCP `≥ 4000ms`, 또는 미렌더 상태에서 스켈레톤 없음 | `mod_bounce.py` L190 (`4000`), `check_bn03_slow_3g` |
| **SL-01**<br>과잉 굴곡·중첩 | 테두리/배경 박스 중 `radius ≥ 16px` 비율×`22` + 3중 이상 중첩 수×`6`(최대 12) | 합계 최대 `34점` (`< 12`이면 양호) | `mod_slop.py` L39, L47, L92–93 |
| **SL-02**<br>AI 클리셰 장식 | `✨🚀⚡🔥` 작은 뱃지×`9` + 보라/인디고 그라데이션×`12` | 합계 최대 `33점` (`0`이면 양호) | `mod_slop.py` L107 |
| **SL-03**<br>한글·숫자 타이포 | 한글 `word-break: keep-all` 미적용률×`20` + 숫자 `tabular-nums` 미적용률×`13` | 합계 최대 `33점` (`< 12`이면 양호) | `mod_slop.py` L124–125 |

---

## 3. 생존 등급 규칙 (`backend/engine/grader.py`)
- **`DOA` (출시 즉시 사망):** `CR-01`, `CR-02`, `CR-03`, `LK-03` 중 `1건` 이상 실패
- **`BLEEDING` (수명 단축):** 치명 결함은 없으나 `LK-01`, `LK-02`, `BN-01`, `BN-02`, `BN-03` 중 `1건` 이상 실패
- **`SPARED` (생존 유예):** `CRASH`, `LEAK`, `BOUNCE` 전부 통과
- **AI 티 지수 (`0~100%`):** `SL-01 + SL-02 + SL-03` 합산. 생존 등급(`DOA`/`BLEEDING`/`SPARED`)에는 전혀 영향 없음.

---

## 4. 알려진 한계 / 조정 후보
- [ ] **BN-01 과민:** 본문 인라인 텍스트 링크까지 `44×44px` 기준을 적용해 `chongmubot.vercel.app`이 `159×38px` 등 3건으로 `BLEEDING` 판정됨. 후보: 인라인 `<a>` 제외, 버튼 높이 기준 `40px` 완화, 최소 건수 임계치 도입.
- [ ] **CR-01 범위:** 최고 점수 버튼 `1개`만 클릭하며 로그인 뒤 화면은 검사하지 못함.
- [ ] **CR-02 범위:** 첫 번째 보이는 입력창 `1개`만 테스트함.
- [ ] **LK-02 정확도:** `content-length` 헤더가 없는 응답(chunked/압축 전송)은 `0`으로 집계돼 실제보다 적게 나올 수 있음.
- [ ] **SL 가중치 보정:** `22 / 12 / 9 / 20 / 13` 가중치는 초기 임의값이며 실사이트 데이터 기반 보정 필요.
- [ ] **BN-03 캐시 영향:** 동일 브라우저 컨텍스트의 디스크/메모리 캐시 영향으로 실제 첫 방문자보다 FCP가 빠르게 측정될 수 있음.

---

## 5. 튜닝 로그

| 날짜 | 대상 URL | 항목 | 변경 전 → 후 | 이유 |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-15 | `chongmubot.vercel.app` | (기준선) | `BLEEDING`, slop `45%`, `BN-01` 실패(44px 미달 3건), `SL-01`/`SL-03` 참고 | 첫 실사이트 측정 |
