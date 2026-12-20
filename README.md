<p align="center">
  <img src="frontend/public/logo.png" alt="Anti-Hero Logo" width="180" />
</p>

# Anti-Hero (안티히어로) v3.0 — 사공사자와 미련의 망령

**버린 레포, 지옥에서 꺼내줄게.**

GitHub 레포 주소만 넣으면 0-토큰 정적 파서로 **4속성 망령 파트너**를 소환해 **1층 나태지옥**을 돌파하는 **16:9 HD 2.5D 탑다운 액션 로그라이크**입니다. (`Phaser 3` + `React 19` + `FastAPI`)

- 라이브 서비스: https://anti-hero.onrender.com

---

## 핵심 시스템

- **로비 (`404 나루터` · `빌드 가이드` · `내 명부`)**
  - Public GitHub URL로 망령을 소환하거나, 주소 없이 **사공사자 혼자 출발**해 1층을 먼저 체험할 수 있습니다.
  - 브라우저 `localStorage` 기반 각성 레포 명부(`내 명부`)에서 최고 도달 방, 1층 돌파 여부, 획득 칭호, 도전 횟수를 확인하고 원클릭으로 재소환합니다.
- **0-토큰 GitHub 4속성 망령 소환 (`POST /api/soul/summon`)**
  - 언어 바이트와 `git/trees` 경로 신호를 분석해 `Frontend (FE)` · `Backend (BE)` · `Data·DB (DATA)` · `System·Infra (SYS)` 4속성 백분율, 주혼/부혼, 로그 정규화 스탯, 미련 기질 2종을 산출합니다.
  - 15분 TTL 캐시와 선택적 `GITHUB_TOKEN`을 지원하며, 5,000+ 스타/빅테크 레포는 `tourist` 모드로 판별합니다. 마크다운 전용 백지 레포는 `25/25/25/25` 균형 프로필로 생성됩니다.
- **출발 전 전략 브리핑**
  - 전투 진입 전 **주혼 ↔ 부혼 뒤집기**와 **미련 기질 반전 (순응 ↔ 저항)**으로 빌드 방향을 조정할 수 있습니다.
- **실시간 4속성 진화 & 성향 판정**
  - 시작 `100pt` 기준으로 방 클리어 시 고르는 **영혼 낙인**(`+18pt`, 보스전 `+30pt`)이 누적됩니다.
  - 다른 속성이 현재 주혼을 역전하면 전투 중 **주혼 스킬이 실시간으로 교체**됩니다.
  - 런 종료 시 **태생 vs 본능** 비교 그래프, 10종 페르소나 칭호, **4:5 (`1080×1350`) PNG 판정 카드** 저장을 제공합니다.
- **1층 나태지옥 (3방 + 보스전)**
  - **1방 (입구)**: `//TODO` 좀비와 에러 박쥐 무리 정리.
  - **2방 (정체 구간)**: 시계 기둥으로 탄막을 가리고 둔화 늪과 정예 개체를 돌파.
  - **3방 (보스전)**: **태만판관 '만년초안'** — 회전 시계침, `[내일 하자]` 지연 사각 결계, 체력 50% 이하 박쥐 소환 패턴.

---

## 4속성 스킬 요약

| 속성 | 판정 신호 (언어 · 경로) | 주혼 스킬 (`우클릭 / E`) | 부혼 패시브 (상시) |
| :--- | :--- | :--- | :--- |
| **Frontend (`FE`)** | TS/JS · React · Vue · CSS · HTML · UI | **렌더 플래시**: 부채꼴 5연사 + 0.3초 잔상 재사격 | **연쇄 스파크 각인**: 부적 탄속 +30% · 인근 적 1명 연쇄 감전 |
| **Backend (`BE`)** | Python · Go · Java · Node API · FastAPI | **워커 포탑**: 6초간 자동 조준 수호 포탑 설치 | **관통 넉백 각인**: 평타 1회 관통 · 3타마다 강화 넉백 |
| **Data·DB (`DATA`)** | SQL · Prisma · CSV · ML/PyTorch · migrations | **쿼리 싱크홀**: 3.5초간 적을 끌어모아 감속·부식 | **유도 부식 각인**: 미세 유도 · 3초 중첩 부식 도트 피해 |
| **System·Infra (`SYS`)** | Dockerfile · Rust · C/C++ · Shell · CI/CD | **커널 패링**: 전방 적 탄막 소멸 + 충격파 반격 베기 | **거대화 철벽 실드**: 부적 크기 +35% · 방 입장 시 1회 보호막 |

## 조작키

| 입력 | 동작 |
| :--- | :--- |
| `WASD` / 방향키 | 이동 |
| `좌클릭` (유지) | 404 부적 평타 |
| `우클릭` / `E` | 망령 주혼기 |
| `Space` | 무적 대시 |
| `Q` | 각성기 폭발 |
| `1` / `2` / `3` | 영혼 낙인 즉시 선택 |

---

## 기술 스택 & 구조

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, **Phaser 3** (`1280×720` `Scale.FIT`, 5-depth Y-sort, `InputAdapter` 추상화 및 하단 엄지 안전 구역 설계)
- **Backend**: FastAPI, Pydantic, httpx (Playwright·LLM 의존성 제거)
  - `GET / HEAD /health` — 헬스체크
  - `POST /api/soul/summon` — 0-토큰 GitHub 4속성 망령 파싱 (`github_url` 비어 있으면 단독 출발 프로필 반환)
  - 정적 SPA 서빙 (`frontend/dist`)

---

## 버전 히스토리

| 버전 | 주요 변경 내용 |
| :--- | :--- |
| **v1.0 ~ v2.3** | 기존 웹·GitHub 배포 전 출시 검문소 시대 (Playwright 실브라우저 탐색, 34종 정밀 검문, 2단계 AI 수정 지시서, PC/모바일 타깃 가중치) |
| **v3.0 (현재)** | **Phaser 3 기반 2.5D 액션 로그라이크 전면 피벗** — 0-토큰 GitHub 4속성 망령 파서, 1층 나태지옥 3방+보스(`태만판관 '만년초안'`), 새 다크 게이트 로비(`404 나루터`·`빌드 가이드`·`내 명부`), 4:5 성향 판정 카드, 경량 Dockerfile |

---

## 로컬 실행 및 검증 (Windows PowerShell)

```powershell
# 1. Python 가상환경 생성 및 백엔드 설치
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt

# 2. 프론트엔드 설치 및 프로덕션 빌드
cd frontend
npm install
npm run build
cd ..

# 3. API + 정적 SPA 실행 (http://127.0.0.1:8000)
uvicorn backend.main:app --reload --port 8000
```

- **프론트 개발 서버(HMR)**: `npm --prefix frontend run dev` (`http://localhost:5173`, `/api`·`/health` → `127.0.0.1:8000` 프록시)
- **선택 환경변수**: `backend/.env`에 `GITHUB_TOKEN`을 추가하면 GitHub API 시간당 요청 한도가 올라갑니다. (토큰 없이도 동작)
- **Docker 실행**: `Dockerfile` 포함 (Node 22 빌드 + Python 3.13 런타임, 포트 `8000`)

### 품질 검증 명령

```powershell
.\.venv\Scripts\ruff.exe check backend
.\.venv\Scripts\python.exe -m pytest backend/tests -v
npm --prefix frontend run build
npm --prefix frontend run lint:dead
```

---

## 기획 및 참고 문서

- **v3.0 게임 문서**
  - [game/anti_hero.md](game/anti_hero.md) — 게임 핵심 콘셉트 및 시스템 기획
  - [game/4_6.md](game/4_6.md) — 층별 구성 및 미련 기질 설계
  - [docs/anti-hero-hell-gate-plan.md](docs/anti-hero-hell-gate-plan.md) — 404 나루터 구현 계획서
  - [docs/AGENTS.md](docs/AGENTS.md) — 개발 규칙 (Ponytail)
- **과거 v2 스캐너 아카이브**: `docs/`, `docs/archive/`
