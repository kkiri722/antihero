import math
import re
import zlib

from backend.engine.mod_slop import extract_design_score
from backend.models import CheckFinding, KeyStat, ModulesResult, PillarScore, Verdict, WasteEstimate

DOA_CODES = {"CR-01", "CR-02", "CR-03", "LK-03", "LK-04", "LK-05", "LK-07", "LK-08", "LK-09", "LK-10", "LK-11", "BN-01", "BN-02", "GH-01", "GH-06"}
BLEEDING_CODES = {"CR-04", "CR-05", "LK-01", "LK-02", "LK-06", "LK-08", "LK-10", "BN-01", "BN-02", "BN-03", "BN-04", "GR-02", "LG-01", "GH-02", "GH-03", "GH-04", "GH-05", "GH-06"}

CRITICAL_PENALTY = {
    "LK-04": 45, "LK-05": 45, "LK-03": 45, "LK-07": 45, "LK-08": 40, "LK-09": 40, "LK-10": 45,
    "LK-11": 45, "GH-01": 45, "GH-06": 40, "GH-05": 35, "CR-01": 30, "CR-02": 30, "CR-03": 30, "CR-05": 30,
}
WARNING_PENALTY = {
    "LK-03": 24,
    "CR-04": 20,
    "LK-01": 20,
    "LK-08": 18,
    "LK-10": 18,
    "CR-05": 18,
    "LK-02": 18,
    "CR-02": 16,
    "GH-05": 16,
    "GH-06": 18,
    "LG-01": 15,
    "CR-03": 14,
    "BN-01": 14,
    "BN-02": 14,
    "BN-03": 14,
    "BN-04": 14,
    "GR-01": 14,
    "GR-02": 12,
    "GH-02": 14,
    "GH-03": 14,
    "GH-04": 12,
}
SECURITY_DOA_CODES = {"LK-03", "LK-04", "LK-05", "LK-07", "LK-08", "LK-09", "LK-10", "LK-11", "GH-01", "GH-06"}
SECURITY_DOA_SCORE_CAP = 30
DOA_SCORE_CAP = 38
SCORE_PERCENT_CURVE = [(100, 1), (92, 8), (82, 28), (70, 48), (55, 68), (40, 82), (25, 92), (0, 99)]

HEADLINES = {
    "DOA": "이대로 오픈하면 10분 컷\n404 부적 붙이고 로컬 봉인 각",
    "BLEEDING": "당장 죽진 않는데 출혈 지속\n통장과 유저가 먼저 말라죽을 각",
    "SPARED": "털어봐도 멀쩡 클린\n오늘은 살려둔다 바로 오픈 각",
}

PRIORITY = [
    "LK-04", "LK-05", "LK-03", "LK-07", "LK-11", "LK-09", "LK-10", "LK-08", "GH-01", "GH-06",
    "CR-01", "CR-02", "CR-03", "CR-05", "CR-04", "GH-05", "LK-06", "LK-01", "LK-02",
    "LG-01", "BN-04", "BN-02", "BN-01", "BN-03", "GR-01", "GR-02", "GH-02", "GH-03", "GH-04",
]

HEADLINE_POOL: dict[str, list[str]] = {
    "LK-04": [
        ".env·.git 경로 웹에 통째 공개\n문 활짝 열어둔 무방비 상태 직빵",
        "서버 설정 파일 브라우저 직통 오픈\n배포 즉시 내리고 키부터 전면 폐기 각",
    ],
    "LK-05": [
        "브라우저 안전장치 끄고 API 키 직행\n소스 보기 한 번이면 계정·과금 끝장",
        "SSR 데이터에 비밀 키 통째 노출\n서버 전용 분리부터 당장 실행 각",
    ],
    "LK-03": [
        "API 키 번들 대문 앞 공개\n내일 아침 과금 폭탄 청구서 예약",
        "클라 번들에 비밀 키 박고 배포 시도\n봇 10분 스캔에 키 털림 확정 각",
        "프로덕션 소스맵까지 활짝 공개\n네 원본 코드 이제 모두의 공유물",
    ],
    "CR-01": [
        "결제 버튼 잠금 없이 중복 발사\n광클 한 방에 주문·환불 지옥 직행",
        "연타 방어 없어 DB 쓰레기장 직전\npending 잠금부터 당장 추가 각",
    ],
    "CR-02": [
        "긴 글 입력 한 번에 앱 런타임 사망\n진상 유저 한 명이면 서비스 끝장",
        "이모지 몇 개에 콘솔 에러 폭발\n입력 경계 처리 없어 404 부적 직행",
    ],
    "CR-03": [
        "깨진 이미지에 썸네일 파손 직빵\n링크 뿌리는 순간 첫인상 사망 각",
        "에셋 4xx·빈 공유 카드 동시 노출\n유입 첫 관문에서 신뢰도 추락",
    ],
    "CR-04": [
        "에러 화면에 서버 스택 트레이스 노출\n내부 DB 구조 해커한테 생중계 중",
        "파일 경로·예외 메시지 그대로 출력\n프로덕션 디버그 노출 당장 차단 각",
    ],
    "CR-05": [
        "정상 입력에도 핵심 버튼 먹통 상태\n껍데기 화면만 올려둔 미완성 직빵",
        "계산 결과 NaN으로 화면 그대로 뻗음\n유저 진입 10초 안에 바로 이탈 각",
    ],
    "LK-06": [
        "보안 헤더 누락에 클릭재킹 구멍 뻥\n기본 응답 헤더 방어막부터 채울 차례",
        "프레임 차단·쿠키 보안 플래그 부재\n브라우저 기본 방패 없이 맨몸 출격",
    ],
    "LK-01": [
        "같은 API 초기 로드마다 중복 폭주\n방문자 늘수록 서버비 줄줄 누수 각",
        "useEffect 루프 타고 호출 수 뻥튀기\n쓸데없는 과금 청구서 예약 완료",
    ],
    "LK-02": [
        "이미지 한 장에 수 메가바이트 비만\n첫 화면 로딩부터 데이터 요금 폭탄",
        "초기 번들·에셋 과체중 심각 수준\n모바일 저속망 유저 절반 바로 탈주",
    ],
    "BN-01": [
        "모바일 터치 영역 작고 화면 넘침\n유저 대부분 폰인데 조작 불편 직빵",
        "390px 뷰포트 가로 스크롤 폭발\n엄지손가락 유저 다 튕겨 나갈 각",
    ],
    "BN-02": [
        "첫 화면 절반 팝업으로 강제 길막\n닫기 누르기 전에 3초 뒤로가기 각",
        "진입 직후 모달 시야 50% 이상 점령\n본문 구경도 전에 유저 이탈 직행",
    ],
    "BN-03": [
        "느린 망에선 한참 동안 백지 화면\n지하철 유저 로딩 기다리다 전부 이탈",
        "3G 환경 FCP 지연에 스켈레톤 부재\n화면 뜨기 전에 뒤로가기 연타 확정",
    ],
    "GH-01": [
        "GitHub 레포에 비밀 키·.env 생커밋\n크롤링 봇 먹잇감 1순위 당장 폐기 각",
        "소스에 API 키 하드코딩 그대로 노출\n키 재발급·gitignore 등록 시급",
    ],
    "GH-02": [
        "안 쓰는 고아 파일·백업 잔재 수북\n레포 군살 정리부터 깔끔하게 추천",
        "빌드 찌꺼기·미사용 파일 방치 중\n안전 격리 청소 한 번 필요한 상태",
    ],
    "GH-03": [
        "미사용 패키지에 console.log 줄줄\n번들 덩치 줄이고 디버그 로그 제거 각",
        "안 쓰는 의존성·민감 로그 그대로 잔존\n정리 한 번이면 구조 훨씬 깔끔",
    ],
    "GH-04": [
        "프로덕션 코드에 localhost 하드코딩\n더미 문구까지 남은 배포 직전 흔적",
        "로컬 테스트 주소·TODO 그대로 방치\n환경변수 분리 후 실서비스 카피 교체 각",
    ],
    "GH-05": [
        "한 파일에 로직 몰빵 비대 구조\n위험 패턴 빼고 모듈 분리 권장",
        "과대 단일 파일에 XSS 위험 패턴 혼재\n안전 가드·파일 쪼개기 필요한 상태",
    ],
    "LK-07": [
        "Supabase 테이블 RLS 자물쇠 실종\n비로그인 외부인도 DB 통째 열람 가능",
        "행 수준 보안(RLS) 미설정 상태\n민감 데이터 무방비 노출 당장 잠금 각",
    ],
    "LK-08": [
        "인증·제한 없는 LLM API 활짝 오픈\n타인이 네 키로 AI 쓰다 과금 폭탄 각",
        "AI 프록시 라우트 잠금장치 전혀 부재\n봇 요청 한 방에 한도 바닥 직행",
    ],
    "LK-09": [
        "어드민 경로·권한 검사 헐거운 상태\n프론트 조작 한 번에 관리자 뚫릴 판",
        "관리자 문 앞 잠금장치 부실 확인\n서버 세션 인증 가드부터 당장 걸 차례",
    ],
    "LK-10": [
        "결제 시크릿·테스트 키 상용 혼입\n결제 금액 위변조·승인 우회 위험 직행",
        "PG 키 분리 및 서버 승인 검증 꼬임\n실결제 열기 전 키 교체·검증 필수",
    ],
    "BN-04": [
        "OS 다크모드 켜면 글자 배경에 증발\n밤에 들어온 유저 눈앞이 깜깜 직빵",
        "다크모드 대비 붕괴로 가독성 사망\n시맨틱 색상 통일로 글씨부터 살릴 각",
    ],
    "GR-01": [
        "공유 미리보기 OG 태그 텅 빈 상태\n링크 뿌려도 클릭률 절반 날아갈 각",
        "카톡·SNS 공유 카드 썸네일 파손\nOG 이미지 연결 전엔 홍보 효과 반감",
    ],
    "GR-02": [
        "검색 봇 차단·noindex 설정 잔존\n구글 검색에 평생 안 뜰 투명 앱 상태",
        "robots.txt 차단 및 404 응답 처리 누락\n검색 유입 통로 스스로 막아둔 셈",
    ],
    "LG-01": [
        "개인정보 수집에 약관·방침 링크 실종\n마케팅 동의 강제까지 법적 리스크 직행",
        "회원가입 폼 필수 약관 연결 누락\n선택 동의 분리부터 깔끔히 정리 각",
    ],
    "LK-11": [
        "Server Action에 로그인 검사 실종\n폼 요청 한 방에 DB 그대로 변조 위험",
        "'use server' 변경 함수 인증 가드 부재\n누구나 데이터 갈아엎는 상태 당장 차단",
    ],
    "GH-06": [
        "치명 CVE 취약점·오타 패키지 혼입\n패키지 버전 업·의존성 교체 당장 시급",
        "알려진 보안 우회 취약 버전 사용 중\n배포 전 lockfile 정리·업그레이드 필수",
    ],
}

PUNCH_LINE: dict[str, str] = {
    "LK-04": ".env·.git 민감 경로 웹 공개",
    "LK-05": "SSR·SDK 비밀 키 클라 직행",
    "LK-03": "API 키·소스맵 번들 노출",
    "LK-07": "Supabase RLS 자물쇠 누락",
    "LK-11": "Server Action 로그인 검증 부재",
    "LK-09": "어드민 권한·경로 잠금 헐거움",
    "LK-10": "PG 결제 키 분리·검증 누락",
    "LK-08": "무인증 AI API 과금 폭탄 구멍",
    "GH-01": "레포 .env·시크릿 키 생커밋",
    "GH-06": "치명 CVE·오타 악성 패키지 혼입",
    "CR-01": "결제·제출 버튼 광클 중복 발사",
    "CR-02": "입력 폭탄에 런타임 예외 사망",
    "CR-03": "4xx 에셋·공유 썸네일 파손",
    "CR-05": "핵심 버튼 먹통·NaN 연산 붕괴",
    "CR-04": "에러 화면 서버 스택 트레이스 노출",
    "GH-05": "위험 XSS 패턴·비대 파일 누적",
    "LK-06": "보안 헤더·클릭재킹 방어 누락",
    "LK-01": "초기 API 중복 호출 요금 누수",
    "LK-02": "비만 에셋·대용량 번들 트래픽 낭비",
    "LG-01": "개인정보처리방침·약관 연결 부재",
    "BN-04": "OS 다크모드 글자 가독성 증발",
    "BN-02": "첫 화면 절반 팝업 강제 길막",
    "BN-01": "모바일 390px 넘침·터치 불가",
    "BN-03": "저속망 FCP 지연·백지 화면",
    "GR-01": "카톡·SNS 공유 카드 이미지 누락",
    "GR-02": "검색 봇 차단·404 처리 누락",
    "GH-02": "고아 파일·빌드 잔재물 누적",
    "GH-03": "미사용 패키지·민감 로그 잔존",
    "GH-04": "프로덕션 내 localhost·더미 잔존",
}

GH05_WARNING_HEADLINES = [
    "한 파일에 코드 과밀 집중\n구조 쪼개고 모듈 분리 권장",
    "600줄 넘는 괴물 파일 발견\n유지보수 지옥 전에 분할 각",
]

LK08_LOOP_HEADLINES = [
    "useEffect 의존성 배열 누락\nAPI 중복 호출로 서버비 누수 각",
    "useEffect 네트워크 무한 루프 위험\n호출 폭주 전에 의존성 점검 필수",
]

SPARED_CLEAN = [
    "치명 결함 0건 클린 합격\n지금 바로 배포 버튼 누를 각",
    "털어봐도 안 터지는 탄탄한 기본기\n아쉽지만 통과 바로 출시 OK",
]

SPARED_SLOP = [
    "기능·보안은 합격인데 AI 냄새 풀풀\n복붙 티 빼고 디자인 개성 살릴 각",
    "안 죽는 건 인정 기본기 통과\nAI 양산형 UI 감성만 손보면 완벽",
]

SPARED_HYGIENE = [
    "실서비스 검문 이상 무 통과\n레포 안쪽 군살만 천천히 정리 각",
    "겉도 보안도 멀쩡 출격 OK\n안 쓰는 파일·긴 파일만 나중에 청소",
]

STAT_LABEL = {
    "CR-01": "광클 중복 요청",
    "CR-02": "입력 폭탄 에러",
    "CR-03": "깨진 에셋·공유 카드",
    "CR-04": "스택 트레이스 노출",
    "CR-05": "핵심 기능 실사용",
    "LK-01": "API 중복 호출",
    "LK-02": "비만 에셋",
    "LK-03": "시크릿·소스맵 노출",
    "LK-04": "민감 파일 노출",
    "LK-05": "SSR·SDK 비밀 혼입",
    "LK-06": "보안 헤더·쿠키",
    "BN-01": "모바일 390px",
    "BN-02": "첫 화면 팝업",
    "BN-03": "저속망 지연",
    "GH-01": "레포 시크릿",
    "GH-02": "불필요 파일",
    "GH-03": "미사용 패키지",
    "GH-04": "로컬 잔재물",
    "GH-05": "코드 위험·비대",
    "LK-07": "Supabase RLS",
    "LK-08": "AI 과금 방어",
    "LK-09": "어드민 권한",
    "LK-10": "결제 PG 키",
    "LK-11": "Server Action 인증",
    "GH-06": "CVE·오타 패키지",
    "BN-04": "다크모드 가독성",
    "GR-01": "카톡·SNS OG",
    "GR-02": "검색 색인·404",
    "LG-01": "개인정보·폼",
}


def _pick(pool: list[str], seed: str) -> str:
    return pool[zlib.crc32(seed.encode("utf-8")) % len(pool)]


def _compute_survival_score(
    all_findings, grade: str, has_auth: bool = False, has_backend: bool = False
) -> int:
    """Compute branched deterministic survival score (excludes AI slop SL-*)."""
    score = 100
    has_security_critical = False
    for f in all_findings:
        if f.passed:
            continue
        if f.severity == "critical":
            score -= CRITICAL_PENALTY.get(f.code, 30)
            if f.code in SECURITY_DOA_CODES:
                has_security_critical = True
        elif f.severity == "warning":
            if f.code == "LK-06":
                score -= 26 if has_auth else (20 if has_backend else 16)
            else:
                score -= WARNING_PENALTY.get(f.code, 14)
    if has_security_critical:
        score = min(score, SECURITY_DOA_SCORE_CAP)
    elif grade == "DOA":
        score = min(score, DOA_SCORE_CAP)
    return max(0, min(100, score))


def _score_to_top_percent(score: int) -> int:
    """Piecewise-linear mapping from fixed survival score to top N%."""
    s = max(0, min(100, score))
    for i in range(len(SCORE_PERCENT_CURVE) - 1):
        s_hi, p_lo = SCORE_PERCENT_CURVE[i]
        s_lo, p_hi = SCORE_PERCENT_CURVE[i + 1]
        if s >= s_lo:
            if s_hi == s_lo:
                return max(1, min(99, p_lo))
            ratio = (s_hi - s) / (s_hi - s_lo)
            pct = round(p_lo + ratio * (p_hi - p_lo))
            return max(1, min(99, pct))
    return 99


REPO_SEC_CODES = {"LK-07", "LK-08", "LK-09", "LK-10", "LK-11", "GH-01", "GH-06"}

# 29 core check codes (+ 5 design SL-01..05 = 34 total checks)
BASE_MAX_RISK: dict[str, int] = {
    "CR-01": 14, "CR-02": 14, "CR-03": 14, "CR-04": 7, "CR-05": 14,
    "LK-01": 8, "LK-02": 7, "LK-03": 18, "LK-04": 18, "LK-05": 18,
    "LK-06": 11, "LK-07": 18, "LK-08": 18, "LK-09": 18, "LK-10": 18, "LK-11": 18,
    "BN-01": 7, "BN-02": 9, "BN-03": 7, "BN-04": 6,
    "GR-01": 4, "GR-02": 5, "LG-01": 6,
    "GH-01": 18, "GH-02": 4, "GH-03": 5, "GH-04": 7, "GH-05": 14, "GH-06": 18,
}


def _base25_deduction(
    f: CheckFinding,
    has_auth: bool = False,
    has_backend: bool = False,
    target_platform: str = "hybrid",
) -> int:
    """Fine-grained deduction in 25-point pillar units."""
    if f.severity == "critical":
        base = 18 if f.code in SECURITY_DOA_CODES else 14
        if target_platform == "mobile" and f.code in ("BN-01", "BN-02", "BN-03"):
            return round(base * 1.5)
        return base

    if f.code == "LK-03":
        return 7 if "단순 공개 노출" in (f.detail or "") else 9
    if f.code == "LK-06":
        d = f.detail or ""
        if "CORS" in d or "인증 쿠키" in d:
            return 11
        if has_auth:
            return 10
        if has_backend:
            return 8
        if "HSTS" in d and d.count("누락") == 1:
            return 2
        return 4
    if f.code == "LK-01":
        m = re.search(r"(\d+)회", f.metric or f.detail or "")
        return 8 if (m and int(m.group(1)) >= 5) else 5
    if f.code in ("LK-10", "GH-05", "GH-06"):
        return 8
    if f.code in ("CR-04", "LK-08", "GH-04"):
        return 7

    base = 5
    if f.code == "BN-02":
        d = f.detail or ""
        met = f.metric or ""
        if "탈출 불가" in d or "닫기 불가" in met:
            base = 9
        else:
            m = re.search(r"(\d+)%", met or d)
            base = 7 if (m and int(m.group(1)) >= 50) else 5
    elif f.code in ("BN-03", "LK-02"):
        txt = f"{f.metric or ''} {f.detail or ''}"
        if "심각" in txt or "미렌더링" in txt:
            base = 7
        elif "경미" in txt:
            base = 3
        else:
            base = 5
    elif f.code == "BN-01":
        d = f.detail or ""
        if "가려 터치 불가" in d or "무반응" in d or "햄버거" in d:
            base = 7
        elif "넘침" in d or "이탈" in d:
            base = 4
        else:
            m = re.search(r"(\d+)건", f.metric or d)
            base = 4 if (m and int(m.group(1)) >= 3) else 3
    elif f.code == "CR-05":
        txt = f"{f.metric or ''} {f.detail or ''}"
        if "오염" in txt or "NaN" in txt:
            return 8
        if "무반응" in txt or "데드" in txt:
            return 7
        return 5
    elif f.code == "CR-02":
        return 6
    elif f.code == "LG-01":
        return 6
    elif f.code == "BN-04":
        m = re.search(r"(\d+)곳", f.detail or "")
        return 6 if (m and int(m.group(1)) >= 5) else 3
    elif f.code == "GR-02":
        return 3 if "404" in (f.metric or f.detail or "") and "차단" not in (f.detail or "") else 5
    elif f.code == "GR-01":
        return 4

    if target_platform == "mobile" and f.code in ("BN-01", "BN-02", "BN-03"):
        return round(base * 1.5)
    return base


def _score_pillar(
    key: str,
    label: str,
    items: list[CheckFinding],
    max_score: int,
    has_auth: bool = False,
    has_backend: bool = False,
    target_platform: str = "hybrid",
) -> tuple[PillarScore, float]:
    """Compute pillar score using skipped-coverage re-normalization; returns (PillarScore, exact float S_p)."""
    executed = [f for f in items if (f.status or ("pass" if f.passed else "fail")) in ("pass", "fail")]
    skipped = [f for f in items if f.status == "skipped"]

    exec_risk = sum(BASE_MAX_RISK.get(f.code, 10) for f in executed)
    tot_risk = exec_risk + sum(BASE_MAX_RISK.get(f.code, 10) for f in skipped)
    coverage = (exec_risk / tot_risk) if tot_risk > 0 else 1.0

    d_sum = 0.0
    hygiene_deduct = 0.0
    has_critical = False
    has_warning = False
    has_hygiene = False

    for f in executed:
        if f.passed:
            continue
        if f.axis == "hygiene":
            has_hygiene = True
            hygiene_deduct = min(4.0, hygiene_deduct + 1.0)
            continue
        if f.severity == "critical":
            has_critical = True
        elif f.severity == "warning":
            has_warning = True
        d_sum += float(
            _base25_deduction(
                f, has_auth=has_auth, has_backend=has_backend, target_platform=target_platform
            )
        )

    d_sum += hygiene_deduct
    if d_sum > 0:
        r_p = max(0.0, 25.0 - (d_sum / coverage if coverage > 0 else d_sum))
    else:
        r_p = 25.0

    exact_sp = r_p * (max_score / 25.0)
    display_score = max(0, min(max_score, round(exact_sp)))
    tone = "danger" if has_critical else ("warn" if has_warning else ("info" if has_hygiene else "ok"))
    return PillarScore(key=key, label=label, score=display_score, max_score=max_score, tone=tone), exact_sp


def _compute_pillar_scores(
    modules: ModulesResult,
    design_score: int,
    has_auth: bool = False,
    has_backend: bool = False,
    scan_mode: str = "quick",
    target_platform: str = "hybrid",
) -> tuple[list[PillarScore], float]:
    design_tone = "ok" if design_score >= 8 else ("info" if design_score >= 5 else ("warn" if design_score >= 3 else "danger"))
    design_pillar = PillarScore(key="design", label="디자인·개성", score=design_score, max_score=10, tone=design_tone)

    if scan_mode == "repo":
        sec_items = [f for f in modules.repo if f.code in REPO_SEC_CODES]
        code_items = [f for f in modules.repo if f.code not in REPO_SEC_CODES]
        p_sec, s_sec = _score_pillar("leak", "보안·시크릿", sec_items, 60, has_auth, has_backend, target_platform)
        p_code, s_code = _score_pillar("repo", "코드 품질", code_items, 40, has_auth, has_backend, target_platform)
        return [p_sec, p_code], round(s_sec + s_code, 1)

    if modules.repo or scan_mode == "deep":
        repo_sec = [f for f in modules.repo if f.code in REPO_SEC_CODES]
        repo_code = [f for f in modules.repo if f.code not in REPO_SEC_CODES]
        if target_platform == "desktop":
            w_leak, w_crash, w_bounce, w_repo = 30, 30, 15, 15
        elif target_platform == "mobile":
            w_leak, w_crash, w_bounce, w_repo = 25, 25, 30, 10
        else:
            w_leak, w_crash, w_bounce, w_repo = 30, 25, 20, 15
        specs = [
            ("leak", "보안", modules.leak + repo_sec, w_leak),
            ("crash", "안정성", modules.crash, w_crash),
            ("bounce", "속도·UX", modules.bounce, w_bounce),
            ("repo", "소스·정리", repo_code, w_repo),
        ]
    else:
        if target_platform == "desktop":
            w_leak, w_crash, w_bounce = 35, 35, 20
        elif target_platform == "mobile":
            w_leak, w_crash, w_bounce = 30, 25, 35
        else:
            w_leak, w_crash, w_bounce = 35, 30, 25
        specs = [
            ("leak", "보안", modules.leak, w_leak),
            ("crash", "안정성", modules.crash, w_crash),
            ("bounce", "속도·UX", modules.bounce, w_bounce),
        ]

    pillars: list[PillarScore] = []
    exact_sum = float(design_score)
    for k, lbl, items, w in specs:
        ps, sp = _score_pillar(k, lbl, items, w, has_auth, has_backend, target_platform)
        pillars.append(ps)
        exact_sum += sp
    pillars.append(design_pillar)
    return pillars, round(exact_sum, 1)


def _compute_benchmark(
    grade: str,
    total_score: int,
    site_profile: str,
    applicable_count: int,
    has_security_critical: bool,
    auth_wall_detected: bool,
    scan_mode: str,
    hygiene_issue_count: int,
    coverage_insufficient: bool = False,
) -> tuple[str, str]:
    """10-band precision tier evaluation keyed strictly on capped total_score + grade."""
    if grade == "DOA":
        if has_security_critical or total_score <= 24:
            return (
                "로컬 PC 봉인 · 긴급 대피",
                "키·DB·어드민이 열려 있어. 배포 10분 만에 털릴 상태니 당장 막아.",
            )
        return (
            "배포 차단 · 즉사",
            "버튼 먹통·크래시·중복 결제 위험 확인. 핵심 결함 수정 전 배포 금지.",
        )

    if coverage_insufficient:
        if total_score >= 70:
            return (
                "지인 단톡방 베타급 · B (일부 검문 생략)",
                "예산 초과로 일부 핵심 검문을 건너뛰어 상용 A·S 등급을 발급할 수 없어.",
            )
        if total_score >= 60:
            return (
                "클로즈드 테스트급 · C+ (일부 검문 생략)",
                "예산 초과로 검문 일부가 생략됐고 경고가 남아 있어 재측정·수리가 필요해.",
            )
        if total_score >= 50:
            return (
                "해커톤 발표 3분 컷 · C (일부 검문 생략)",
                "검문 일부 생략과 경고 누적으로 실서비스 투입 전 정비가 필요해.",
            )
        return (
            "응급실 직행 · D (일부 검문 생략)",
            "다수 경고와 미검문 영역이 겹쳐 이대로 열면 장애 위험이 높아.",
        )

    if site_profile == "정적·랜딩 앱" and grade == "SPARED" and applicable_count <= 8:
        return (
            "디지털 명함 · 티저 전단지급",
            "터질 DB도, 돈 샐 API도 없어서 통과. 아직 '웹서비스'보단 예쁜 인터넷 전단지야.",
        )

    if auth_wall_detected and scan_mode == "quick" and grade == "SPARED":
        return (
            "대문 경비실만 합격 (내부 미검증)",
            "로비는 완벽한데 로그인 벽 뒤는 못 봤어. GitHub 레포까지 넣어 정밀 검사해봐.",
        )

    if scan_mode == "repo" and grade == "SPARED" and total_score >= 90:
        if total_score >= 96 and hygiene_issue_count == 0:
            return (
                "정적 코드 검문 · S (런타임 URL 미검증)",
                "코드 레벨 시크릿·RLS·구조 모두 깔끔! 배포 URL까지 연결하면 최종 S 인증 가능해.",
            )
        return (
            "정적 코드 검문 · A+ (런타임 URL 미검증)",
            "실서비스 치명 결함은 없지만 배포 URL 환경(헤더·모바일·속도)은 아직 미검증이야.",
        )

    if grade == "SPARED" and total_score >= 96 and hygiene_issue_count == 0:
        return (
            "상용 프로덕션 · S",
            "흠잡을 데 없다. 안정성·보안·개성까지 완성됐으니 지금 바로 배포해.",
        )
    if grade == "SPARED" and total_score >= 90:
        if hygiene_issue_count > 0:
            return (
                "상용 출시 가능 · A+ (정리 권장)",
                "실서비스 합격. 레포 안쪽 군살만 천천히 정리하면 완벽해.",
            )
        return (
            "상용 출시 가능 · A+",
            "실전 투입 합격. 기본기가 탄탄해 퍼블릭 출시해도 충분해.",
        )
    if total_score >= 85:
        return (
            "출시 직전 · A",
            "거의 끝났다. 남은 경고 1개만 막으면 상용 오픈 가능해.",
        )
    if total_score >= 78:
        return (
            "오픈 베타급 · B+",
            "퍼블릭 베타 공개 OK. 실유저 늘기 전에 남은 경고 구멍만 메워.",
        )
    if total_score >= 70:
        return (
            "지인 단톡방 베타급 · B",
            "지인 테스트까진 버텨. 외부 홍보 돌리기 전 경고 항목 수리 필요.",
        )
    if total_score >= 60:
        return (
            "클로즈드 테스트급 · C+",
            "혼자 쓸 땐 멀쩡해도 유저 50명만 들어오면 여기저기 삐걱거려.",
        )
    if total_score >= 50:
        return (
            "해커톤 발표 3분 컷 · C",
            "발표 데모는 버티겠는데 실서비스 열면 바로 이탈·요금 누수 각.",
        )
    return (
        "응급실 직행 · D",
        "경고가 너무 많이 쌓였어. 이대로 열면 첫날부터 제보 폭탄이야.",
    )


def compute_verdict(
    modules: ModulesResult,
    slop_score: int,
    extra_api_calls: int,
    wasted_bandwidth_gb: float,
    seed: str = "",
    duration_sec: float = 0.0,
    intercepted_writes: int = 0,
    has_auth: bool = False,
    has_backend: bool = False,
    auth_wall_detected: bool = False,
    scan_mode: str = "quick",
    target_platform: str = "hybrid",
) -> Verdict:
    platform = target_platform if target_platform in ("hybrid", "desktop", "mobile") else "hybrid"
    bounce_adjusted: list[CheckFinding] = []
    for f in modules.bounce:
        if f.code == "BN-01" and not f.passed:
            if platform == "desktop" and f.severity != "critical":
                bounce_adjusted.append(
                    f.model_copy(
                        update={
                            "axis": "hygiene",
                            "severity": "info",
                            "detail": f"{f.detail} (PC 전용 모드 — 모바일 참고)".strip(),
                        }
                    )
                )
                continue
            if platform == "hybrid" and f.severity == "warning":
                txt = f"{f.metric or ''} {f.detail or ''}"
                has_major = any(tok in txt for tok in ("가려 터치 불가", "무반응", "햄버거", "이탈"))
                if not has_major:
                    m_ov = re.search(r"\+(\d+)px", txt)
                    m_tiny = re.search(r"(\d+)건", txt)
                    ov_px = int(m_ov.group(1)) if m_ov else 0
                    tiny_n = int(m_tiny.group(1)) if m_tiny else 0
                    minor_overflow_only = m_ov is not None and ov_px <= 20 and m_tiny is None
                    minor_tiny_only = m_ov is None and m_tiny is not None and 1 <= tiny_n <= 2
                    if minor_overflow_only or minor_tiny_only:
                        bounce_adjusted.append(
                            f.model_copy(
                                update={
                                    "axis": "hygiene",
                                    "severity": "info",
                                    "detail": f"{f.detail} (하이브리드 모드 — 경미한 모바일 참고)".strip(),
                                }
                            )
                        )
                        continue
        bounce_adjusted.append(f)
    modules.bounce = bounce_adjusted

    slop = max(0, min(100, slop_score))
    all_findings = modules.crash + modules.leak + modules.bounce + modules.repo
    release_findings = [f for f in all_findings if f.axis == "release"]
    hygiene_findings = [f for f in all_findings if f.axis == "hygiene"]
    hygiene_issue_count = sum(1 for f in hygiene_findings if not f.passed)

    # Severity-driven DOA on Axis A (release) only — Axis B hygiene never degrades grade/tier
    if any(not f.passed and f.severity == "critical" for f in release_findings):
        grade = "DOA"
    elif any(not f.passed for f in release_findings):
        grade = "BLEEDING"
    else:
        grade = "SPARED"

    priority_idx = {c: i for i, c in enumerate(PRIORITY)}
    failed = sorted(
        [f for f in release_findings if not f.passed and f.code in priority_idx],
        key=lambda f: (0 if f.severity == "critical" else 1, priority_idx[f.code]),
    )

    if failed:
        top_f = failed[0]
        top_txt = f"{top_f.metric or ''} {top_f.detail or ''}"
        special_override: str | None = None
        if top_f.code == "BN-02" and ("탈출 불가" in top_txt or "닫기 불가" in top_txt):
            special_override = "닫기 버튼도 안 먹는 강제 팝업\n탈출 불가 바로 탭 종료 각"
        elif top_f.code == "BN-01" and ("가려 터치 불가" in top_txt or "햄버거" in top_txt):
            special_override = "고정 바에 가려지거나 햄버거 먹통\n모바일 유저 진입 컷 직빵"
        elif top_f.code == "CR-02" and "몽키" in top_txt:
            special_override = "2초 막 눌렀더니 앱 그대로 사망\n런타임 예외부터 당장 컷"
        elif top_f.code == "GH-05" and top_f.severity == "warning":
            special_override = _pick(GH05_WARNING_HEADLINES, seed)
        elif top_f.code == "LK-08" and top_f.severity == "warning":
            special_override = _pick(LK08_LOOP_HEADLINES, seed)

        if len(failed) >= 3:
            punch_lines: list[str] = []
            seen_punch: set[str] = set()
            for idx, item in enumerate(failed):
                if idx == 0 and special_override:
                    line = special_override.split("\n", 1)[0]
                else:
                    line = PUNCH_LINE.get(item.code, item.title)
                if line not in seen_punch:
                    seen_punch.add(line)
                    punch_lines.append(line)
                if len(punch_lines) >= 3:
                    break
            closer = "배포 금지 로컬 봉인 각" if grade == "DOA" else "수정 전 오픈 절대 비추"
            punch_lines.append(closer)
            headline = "\n".join(punch_lines[:4])
        elif special_override:
            headline = special_override
        else:
            pool = HEADLINE_POOL.get(top_f.code)
            headline = _pick(pool, seed) if pool else HEADLINES[grade]
    elif hygiene_issue_count > 0:
        headline = _pick(SPARED_HYGIENE, seed)
    else:
        headline = _pick(SPARED_SLOP if slop >= 50 else SPARED_CLEAN, seed)

    key_stats: list[KeyStat] = []
    critical_count = sum(1 for f in release_findings if not f.passed and f.severity == "critical")
    if critical_count > 0:
        key_stats.append(KeyStat(label="치명 결함", value=f"{critical_count}건", tone="danger"))

    for f in failed:
        if len(key_stats) >= 3:
            break
        key_stats.append(
            KeyStat(
                label=STAT_LABEL[f.code],
                value=f.metric or f.title,
                tone="danger" if f.severity == "critical" else "warn",
            )
        )

    total_core_count = len(release_findings)
    applicable_count = sum(1 for f in release_findings if f.status in ("pass", "fail"))
    skipped_count = sum(1 for f in release_findings if f.status == "skipped")
    passed_cnt = sum(1 for f in release_findings if f.passed)
    if len(key_stats) < 3:
        key_stats.append(KeyStat(label="핵심 검사 통과", value=f"{passed_cnt}/{total_core_count}", tone="muted"))
    if len(key_stats) < 3 and duration_sec > 0:
        key_stats.append(KeyStat(label="스캔 소요", value=f"{duration_sec:.1f}초", tone="muted"))
    if len(key_stats) < 3:
        key_stats.append(KeyStat(label="외부 쓰기 차단", value=f"{intercepted_writes}건 안전 차단", tone="muted"))

    site_profile = (
        "GitHub 소스 분석"
        if scan_mode == "repo"
        else ("인증·백엔드 앱" if has_auth else ("데이터·폼 앱" if has_backend else "정적·랜딩 앱"))
    )
    has_security_critical = any(
        not f.passed and f.severity == "critical" and f.code in SECURITY_DOA_CODES
        for f in release_findings
    )
    design_score = extract_design_score(modules.slop, slop)
    pillar_scores, s_raw = _compute_pillar_scores(
        modules,
        design_score=design_score,
        has_auth=has_auth,
        has_backend=has_backend,
        scan_mode=scan_mode,
        target_platform=platform,
    )

    core_items = [
        f for f in all_findings
        if (f.status or ("pass" if f.passed else "fail")) in ("pass", "fail", "skipped")
    ]
    exec_risk_all = sum(
        BASE_MAX_RISK.get(f.code, 10)
        for f in core_items
        if (f.status or ("pass" if f.passed else "fail")) in ("pass", "fail")
    )
    tot_risk_all = sum(BASE_MAX_RISK.get(f.code, 10) for f in core_items)
    c_total = (exec_risk_all / tot_risk_all) if tot_risk_all > 0 else 1.0

    stage3_map = {f.code: f for f in modules.crash if f.code in ("CR-01", "CR-02", "CR-05")}
    all_stage3_skipped = len(stage3_map) == 3 and all(f.status == "skipped" for f in stage3_map.values())
    coverage_insufficient = (scan_mode != "repo") and (c_total < 0.80 or all_stage3_skipped)

    # 7-level Ceiling Cap Priority Chain (strictest cap always wins via min)
    s_clamped = s_raw
    if grade != "DOA" and s_clamped <= 39.0:
        s_clamped = 40.0  # Priority 3: multiple warnings without critical never drop into CRASH-DOA (<40)

    cap = 100
    if has_security_critical:
        cap = min(cap, 24)  # Priority 1: LEAK critical or GH-01
    elif grade == "DOA":
        cap = min(cap, 39)  # Priority 2: CRASH / non-security DOA critical

    if coverage_insufficient:
        cap = min(cap, 77)  # Priority 4: <80% budget coverage or Stage 3 skipped
    if grade == "BLEEDING":
        cap = min(cap, 89)  # Priority 5: any release warning
    if hygiene_issue_count >= 1:
        cap = min(cap, 95)  # Priority 6: hygiene issue cannot enter S tier (>=96)

    total_score = max(0, min(cap, int(math.floor(min(s_clamped, float(cap)) + 0.5))))

    survival_score = total_score
    top_percent = _score_to_top_percent(total_score)
    benchmark_tier, benchmark_comment = _compute_benchmark(
        grade=grade,
        total_score=total_score,
        site_profile=site_profile,
        applicable_count=applicable_count,
        has_security_critical=has_security_critical,
        auth_wall_detected=auth_wall_detected,
        scan_mode=scan_mode,
        hygiene_issue_count=hygiene_issue_count,
        coverage_insufficient=coverage_insufficient,
    )

    return Verdict(
        grade=grade,
        headline=headline,
        slop_score=slop,
        design_score=design_score,
        survival_score=survival_score,
        top_percent=top_percent,
        total_score=total_score,
        site_profile=site_profile,
        benchmark_tier=benchmark_tier,
        benchmark_comment=benchmark_comment,
        applicable_count=applicable_count,
        total_core_count=total_core_count,
        skipped_count=skipped_count,
        auth_wall_detected=auth_wall_detected,
        hygiene_issue_count=hygiene_issue_count,
        pillar_scores=pillar_scores,
        estimated_waste_per_1k_visitors=WasteEstimate(
            extra_api_calls=extra_api_calls,
            wasted_bandwidth_gb=wasted_bandwidth_gb,
        ),
        key_stats=key_stats[:3],
    )
