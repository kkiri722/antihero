# Anti-Hero (안티히어로)

배포 버튼 누르기 직전 URL 하나만 넣으면 15초 만에 **진상 파괴(CRASH) · 요금/시크릿 누수(LEAK) · 3초 이탈(BOUNCE) · AI 티(SLOP)** 를 원패스로 털어주는 출시 생존 검문소.

## 다른 PC에서 바로 실행하기

```powershell
# 1. Python 가상환경 생성 및 백엔드 설치
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
python -m playwright install chromium

# 2. 프론트엔드 설치 및 빌드
cd frontend
npm install
npm run build
cd ..

# 3. 실행 (선택: GEMINI_API_KEY 설정 시 LLM 브리핑 활성화, 없으면 100% 로컬 Fallback 동작)
uvicorn backend.main:app --reload --port 8000
```

- 개발 모드 프론트(HMR): `cd frontend; npm run dev` (`http://localhost:5173`)
- 프로덕션 단일 서버: `http://127.0.0.1:8000`
- 테스트 실행: `.\.venv\Scripts\python.exe -m pytest backend/tests/test_antihero.py -v`
- 판정 기준/튜닝 기록: [docs/judging_criteria.md](docs/judging_criteria.md)
