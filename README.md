<p align="center">
  <img src="frontend/public/logo.png" alt="Anti-Hero Logo" width="180" />
</p>

# Anti-Hero (안티히어로)

**배포 버튼 누르기 직전 URL과 GitHub 주소만 넣으면 15초 만에 앱의 실서비스 생존력을 털어주는 출시 검문소**

바이브코딩으로 빠르게 만든 웹 앱이 배포 직후 터지거나(크래시·중복 결제), API 키·DB가 털리거나(보안·과금 누수), 모바일에서 이탈하지 않도록 **Playwright 실브라우저 공격 + CDP 실측 + AST/정규식 정적 분석**만으로 100% 결정론적 판정과 2단계 복붙 패치 프롬프트를 제공합니다.

---

## 핵심 기능 (v2.2)

- **3가지 검문 모드**
  - **정밀분석 (`URL + GitHub`)**: 보안(30) · 안정성(25) · 속도·UX(20) · 소스·정리(15) · 디자인·개성(10) — **100점 만점**
  - **URL 주소 단독**: 보안(35) · 안정성(30) · 속도·UX(25) · 디자인·개성(10) — **100점 만점**
  - **GitHub 코드 단독**: 보안·시크릿(60) · 코드 품질(40) — **100점 만점** *(실행 없이 0토큰 정적 분석)*
- **100% 결정론적 34종 검문 (LLM 의존도 0%)**
  - 판정 점수와 등급(`DOA` · `BLEEDING` · `SPARED`, 10단계 정밀 티어)은 실측과 정적 규칙만으로 재현됩니다. `GEMINI_API_KEY`는 선택적으로 3줄 브리핑 말투 보강에만 사용됩니다.
- **실서비스 무해성 가드레일**
  - 사설 IP·내부망·정부/금융·빅테크 도메인 컷오프 및 `max_redirects=0` 302 리다이렉트 SSRF 차단
  - `ACTIVE_ATTACK` 구간 쓰기 HTTP 요청(`POST/PUT/PATCH/DELETE`·PG 도메인) 1.1초 가상 지연 후 `429` 차단 모킹 + WebSocket 클라이언트→서버 송신 프레임 드롭
- **사고 방지 2단계 복붙 패치 프롬프트**
  - **1단계 (`release`)**: 치명/경고 결함만 최소 변경으로 수정하며 `DO_NOT_TOUCH` 보호 자산(`.cbm`/`.onnx`/`Dockerfile`/워크플로우 등) 삭제·분할을 금지합니다. 스택(`Next.js`, `Vercel`, `Supabase`)별 드롭인 보안 헤더·RLS·세션 가드 스니펫을 함께 제공합니다.
  - **2단계 (`hygiene`)**: 미사용 파일 후보를 즉시 `rm` 하지 않고 `git grep` 전수 조사 후 `_trash_quarantine/` 소프트 격리만 안내합니다.
- **공유 · 재검증 UX**
  - `owner_token` 분리로 검문 실행 브라우저에서만 원본 상세 증거와 패치 프롬프트를 보고, 공개 퍼머링크(`/r/{scan_id}`)는 민감 시크릿·파일 경로를 자동 마스킹합니다.
  - `LK-01/02/08` 누수 시 조건부 방문자 슬라이더 요금 계산기, 패치 복사 후 캐시 우회 재검문(`force=true`), `Before → After` 듀얼 비교 OG PNG 및 4:5 발급증 PNG 저장을 지원합니다.

---

## 버전별 개선 히스토리 (`v1.0 MVP` → `v2.2`)

| 버전 | 주요 변경 및 개선 내용 |
| :--- | :--- |
| **v1.0 MVP** (`3c4815f`) | FastAPI + Playwright 원패스 12대 검문(`CR-01~03`, `LK-01~03`, `BN-01~03`, `SL-01~03`), React + Tailwind v4 UI, 3D 저승사자 마스코트, 로컬 Fallback 패치 프롬프트 구현 |
| **v1.1a ~ v1.1b** (`6d8f4a2` ~ `f5c45f6`) | WCAG 2.2 AA(`24×24px` + 원형 간격) 기반 `BN-01` 과민 오탐 해소, CDP `encodedDataLength` 실측 전환, 격리 콜드 캐시 Slow 4G 측정, `CR-05` Happy-Path + `LK-04/.env`·`LK-05/SSR`·`LK-06/헤더` 추가, 3체급(`정적`·`데이터`·`인증`) 분기 및 브랜드 로고 적용 |
| **v1.5** (`2415e89` ~ `3f1f3a6`) | Public GitHub 정적 분석(`GH-01~05`, `LK-07~10`), 성장·법적 검사(`GR-01/02`, `LG-01`, `BN-04`), SSE `/api/scan/stream` 실시간 중계, `/r/{scan_id}` 동적 OG 퍼머링크 + SVG 배지, `DO_NOT_TOUCH` 2단계 프롬프트, `LK-08 useEffect`·`GR-02` SPA Soft-404 오탐 수정 |
| **v2.0** | 가중치 100점 5기둥 배분(`30/25/20/15/10`), 10단계 정밀 티어(`상용 프로덕션 S` ~ `긴급 대피`), 디자인·개성 v2(`SL-01~05`, AI 복붙 문구·API 배지 감점 및 고유 UI 가산), 3체급 공정 예산, 4:5 발급증 PNG·미니멀 헤더, 판정기준서 PDF 정리 |
| **v2.1** | `ScanPolicy` 2원화(`public_web` / `local_mcp`), 1.1초 `429` 지연 쓰기 인터셉트로 `CR-01` 로딩 잠금 버튼 오탐 해결, `SKIPPED_BUDGET` 커버리지 재정규화, 7단계 안전 상한 캡 우선순위 체인, Next.js `self.__next_f` RSC 스캔·`/admin` SPA·`GH-04` 오탐 수정 |
| **v2.2 (현재)** | WebSocket `ACTIVE_ATTACK` 송신 드롭, 상주 Chromium 풀링(50회 재기동), GitHub `git/trees` + ETag(`304`) + `raw` CDN 패치, `LK-07` 런타임 PII·`user_metadata` RLS 감지, `LK-11` Next.js `"use server"` 인증 누락, `GH-06` 로컬 CVE 50선·타이포스쿼팅 매칭, `GR-01` 정리 참고 하향, `owner_token` 마스킹 분리, 방문자 슬라이더 & 복사 후 재검문 CTA |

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
- **백엔드 전체 테스트:** `.\.venv\Scripts\python.exe -m pytest backend/tests/test_antihero.py -v` *(33/33 통과)*
- **Docker 실행:** `Dockerfile` 포함 (포트 `8000`)

### 선택 환경변수 (`.env`)
| 변수 | 기본값 | 설명 |
| :--- | :--- | :--- |
| `GITHUB_TOKEN` | 미설정 | Public GitHub API 호출 한도 상향 (ETag `304` 캐시와 함께 동작) |
| `GEMINI_API_KEY` | 미설정 | 설정 시 최종 3줄 브리핑·프롬프트 말투만 보강 (미설정 시 100% 로컬 템플릿) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | 요약 보강용 경량 모델 지정 |
| `ANTIHERO_DAILY_LIMIT` | `0` (무제한) | IP당 일일 스캔 횟수 제한 |

---

## 문서 구조

- **최신 기준 문서 (`docs/`)**
  - [docs/anti_hero_v2_2.md](docs/anti_hero_v2_2.md) — Anti-Hero v2.2 통합 마스터 명세서 (Single Source of Truth)
  - [docs/judging_criteria.md](docs/judging_criteria.md) — 판정 기준표, 10단계 티어 및 v1.0 → v2.2 튜닝 로그
  - [docs/Anti-Hero_판정기준서_v2.pdf](docs/Anti-Hero_판정기준서_v2.pdf) — 판정 근거·티어 요약서 PDF
  - [docs/AGENTS.md](docs/AGENTS.md) — 개발 규칙 (Ponytail)
- **개발 히스토리 아카이브 (`docs/archive/`)**
  - 초기 MVP 기획부터 1·2차 딥리서치, LLM 0% 검증, v2.1 핫픽스까지 과정별 문서 보관 (`anti_hero_master_specification.md`, `stitch_prompts.md`, `deep_research_brief.md`, `research.md`, `anti_agent_research.md`, `anti_hero_llm_0.md`, `anti_hero_review_20261215.md`, `anti_hero_v2_1.md`)
