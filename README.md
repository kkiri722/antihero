<p align="center">
  <img src="frontend/public/logo.png" alt="Anti-Hero Logo" width="180" />
</p>

# Anti-Hero (안티히어로)

**배포 버튼 누르기 직전 URL과 GitHub 주소만 넣으면 실제 브라우저로 눌러보고 앱의 실서비스 생존력을 털어주는 출시 검문소**

- 라이브 서비스: https://anti-hero.onrender.com

바이브코딩으로 빠르게 만든 웹 앱이 배포 직후 터지거나(크래시·중복 결제), API 키·DB가 털리거나(보안·과금 누수), 모바일에서 이탈하지 않도록 **Playwright 실브라우저 탐색·공격 + CDP 실측 + AST/정규식 정적 분석**으로 결정론적 판정과 2단계 복붙 수정 지시서를 제공합니다.

---

## 핵심 기능 (v2.3)

- **단일 2입력 자동 모드 판별 · 타깃 환경 선택**
  - 탭 전환 없이 **배포 URL**과 **GitHub 레포 주소** 두 입력칸만으로 입력 조합에 따라 자동 분기됩니다.
  - **정밀분석 (`URL + GitHub`)**: 보안(30) · 안정성(25) · 속도·UX(20) · 소스·정리(15) · 디자인·개성(10) — **100점 만점**
  - **빠른 검사 (`URL` 단독)**: 보안(35) · 안정성(30) · 속도·UX(25) · 디자인·개성(10) — **100점 만점**
  - **코드 검사 (`GitHub` 단독)**: 보안·시크릿(60) · 코드 품질(40) — **100점 만점** *(실행 없이 0토큰 정적 분석)*
  - **타깃 환경 (`PC` / `모바일`)** 선택에 따라 데스크톱·모바일 핵심 검문 가중치를 반영합니다.
- **결정론적 34종 정밀 검문**
  - SPA 완전 렌더링 대기(`load` → `networkidle` → 폰트·프레임 안정화) 후 핵심 버튼·입력·모바일 레이아웃·보안을 실측합니다.
  - 판정 점수와 등급(`DOA` · `BLEEDING` · `SPARED`, 10단계 정밀 티어)은 실측과 정적 규칙만으로 결정되며, 반복 실행해도 동일하게 재현됩니다. (15초 연타 방지 캐시 적용)
- **실서비스 무해성 가드레일**
  - 사설 IP·내부망·정부/금융·빅테크 도메인 컷오프 및 `max_redirects=0` 302 리다이렉트 SSRF 차단, 자체 스캔·빅테크 도메인 404 부적 차단 연출 포함
  - `ACTIVE_ATTACK` 구간 쓰기 HTTP 요청(`POST/PUT/PATCH/DELETE`·PG 도메인) 1.1초 가상 지연 후 `429` 차단 모킹 + WebSocket 클라이언트→서버 송신 프레임 드롭
- **선(先) 보고 · 사용자 선택형 2단계 수정 지시서**
  - 복붙한 AI 에이전트가 코드를 바로 수정하지 않고 **실제 레포를 먼저 확인해 진짜 결함/오탐 여부 표를 보고한 뒤, 사용자가 승인한 항목만 최소 diff로 수정**하도록 강제합니다.
  - **1단계 (`release`)**: 치명/경고 결함만 최소 변경으로 수정하며 `DO_NOT_TOUCH` 보호 자산(`.cbm`/`.onnx`/`Dockerfile`/워크플로우 등) 삭제·분할을 금지합니다.
  - **2단계 (`hygiene`)**: 미사용 파일 후보를 즉시 `rm` 하지 않고 `git grep` 전수 조사 후 `_trash_quarantine/` 소프트 격리만 안내합니다.
- **리포트 · 공유 UX**
  - **통과 항목 우선 표시 → 실패 항목 중요도순** 정렬, 코드 정리 추천은 기본 접힘 토글로 제공해 핵심 결함에 바로 집중할 수 있습니다.
  - `owner_token` 분리로 검문 실행 브라우저에서만 원본 상세 증거와 수정 지시서를 보고, 공개 퍼머링크(`/r/{scan_id}`)는 민감 시크릿·파일 경로를 자동 마스킹합니다.
  - `LK-01/02/08` 누수 시 조건부 방문자 슬라이더 요금 계산기, 4:5 판정 이미지 PNG 저장, 실시간 SSE 진행률 스트리밍(+ keepalive)을 지원합니다.

---

## 버전별 개선 히스토리 (`v1.0 MVP` → `v2.3`)

| 버전 | 주요 변경 및 개선 내용 |
| :--- | :--- |
| **v1.0 MVP** (`3c4815f`) | FastAPI + Playwright 원패스 12대 검문(`CR-01~03`, `LK-01~03`, `BN-01~03`, `SL-01~03`), React + Tailwind v4 UI, 3D 저승사자 마스코트, 로컬 Fallback 패치 프롬프트 구현 |
| **v1.1a ~ v1.1b** (`6d8f4a2` ~ `f5c4f6`) | WCAG 2.2 AA(`24×24px` + 원형 간격) 기반 `BN-01` 과민 오탐 해소, CDP `encodedDataLength` 실측 전환, 격리 콜드 캐시 Slow 4G 측정, `CR-05` Happy-Path + `LK-04/.env`·`LK-05/SSR`·`LK-06/헤더` 추가, 3체급(`정적`·`데이터`·`인증`) 분기 및 브랜드 로고 적용 |
| **v1.5** (`2415e89` ~ `3f1f3a6`) | Public GitHub 정적 분석(`GH-01~05`, `LK-07~10`), 성장·법적 검사(`GR-01/02`, `LG-01`, `BN-04`), SSE `/api/scan/stream` 실시간 중계, `/r/{scan_id}` 동적 OG 퍼머링크 + SVG 배지, `DO_NOT_TOUCH` 2단계 프롬프트, `LK-08 useEffect`·`GR-02` SPA Soft-404 오탐 수정 |
| **v2.0** | 가중치 100점 5기둥 배분(`30/25/20/15/10`), 10단계 정밀 티어(`상용 프로덕션 S` ~ `긴급 대피`), 디자인·개성 v2(`SL-01~05`, AI 복붙 문구·API 배지 감점 및 고유 UI 가산), 3체급 공정 예산, 4:5 발급증 PNG·미니멀 헤더, 판정기준서 PDF 정리 |
| **v2.1** | `ScanPolicy` 2원화(`public_web` / `local_mcp`), 1.1초 `429` 지연 쓰기 인터셉트로 `CR-01` 로딩 잠금 버튼 오탐 해결, `SKIPPED_BUDGET` 커버리지 재정규화, 7단계 안전 상한 캡 우선순위 체인, Next.js `self.__next_f` RSC 스캔·`/admin` SPA·`GH-04` 오탐 수정 |
| **v2.2** | WebSocket `ACTIVE_ATTACK` 송신 드롭, 상주 Chromium 풀링(50회 재기동), GitHub `git/trees` + ETag(`304`) + `raw` CDN 패치, `LK-07` 런타임 PII·`user_metadata` RLS 감지, `LK-11` Next.js `"use server"` 인증 누락, `GH-06` 로컬 CVE 50선·타이포스쿼팅 매칭, `GR-01` 정리 참고 하향, `owner_token` 마스킹 분리, 방문자 슬라이더 & 복사 후 재검문 CTA |
| **v2.3 (현재)** | 단일 2입력 자동 모드 판별, `PC`/`모바일` 타깃 환경 가중치, SPA 완전 렌더링 대기 및 `BN-03` 결정론적 안정화(최대 55s 스캔 예산), 15초 연타 방지 캐시, 선 보고·승인형 수정 지시서, 통과 우선·중요도순 리포트 & 정리 추천 기본 접힘 UX, 404 부적·마스코트 연출, Docker/Render 배포 및 10초 SSE keepalive·`HEAD /health` 지원 |

---

## 로컬 실행 방법 (Windows PowerShell)

```powershell
# 1. Python 가상환경 생성 및 백엔드 설치
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
python -m playwright install chromium

# 2. 프론트엔드 설치 및 프로덕션 빌드
cd frontend
npm install
npm run build
cd ..

# 3. API 서버 실행 (단일 서버: http://127.0.0.1:8000)
uvicorn backend.main:app --reload --port 8000
```

- **프론트 개발 서버(HMR):** `cd frontend; npm run dev` (`http://localhost:5173`)
- **백엔드 전체 테스트:** `.\.venv\Scripts\python.exe -m pytest backend/tests/test_antihero.py -v` *(42/42 통과)*
- **Docker 실행:** `Dockerfile` 포함 (포트 `8000`)

---

## 문서 구조

- **최신 기준 문서 (`docs/`)**
  - [docs/anti_hero_v2_2.md](docs/anti_hero_v2_2.md) — Anti-Hero v2.2 통합 마스터 명세서 (Single Source of Truth)
  - [docs/judging_criteria.md](docs/judging_criteria.md) — 판정 기준표, 10단계 티어 및 v1.0 → v2.2 튜닝 로그
  - [docs/Anti-Hero_판정기준서_v2.pdf](docs/Anti-Hero_판정기준서_v2.pdf) — 판정 근거·티어 요약서 PDF
  - [docs/AGENTS.md](docs/AGENTS.md) — 개발 규칙 (Ponytail)
- **개발 히스토리 아카이브 (`docs/archive/`)**
  - 초기 MVP 기획부터 1·2차 딥리서치, LLM 0% 검증, v2.1 핫픽스까지 과정별 문서 보관 (`anti_hero_master_specification.md`, `stitch_prompts.md`, `deep_research_brief.md`, `research.md`, `anti_agent_research.md`, `anti_hero_llm_0.md`, `anti_hero_review_20261215.md`, `anti_hero_v2_1.md`)
