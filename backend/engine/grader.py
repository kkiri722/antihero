import math
import re
import zlib

from backend.engine.mod_slop import extract_design_score
from backend.models import CheckFinding, KeyStat, ModulesResult, PillarScore, Verdict, WasteEstimate

DOA_CODES = {"CR-01", "CR-02", "CR-03", "LK-03", "LK-04", "LK-05", "LK-07", "LK-08", "LK-09", "LK-10", "LK-11", "GH-01", "GH-06"}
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
    "DOA": "이대로 열면 10분 만에 저승행이야. 404 부적 붙이고 간다.",
    "BLEEDING": "죽진 않는데 네 통장이랑 유저가 먼저 말라죽겠네.",
    "SPARED": "오늘은 살려둔다. 배포 버튼 눌러.",
}

PRIORITY = [
    "LK-04", "LK-05", "LK-03", "LK-07", "LK-11", "LK-09", "LK-10", "LK-08", "GH-01", "GH-06",
    "CR-01", "CR-02", "CR-03", "CR-05", "CR-04", "GH-05", "LK-06", "LK-01", "LK-02",
    "LG-01", "BN-04", "BN-02", "BN-01", "BN-03", "GR-01", "GR-02", "GH-02", "GH-03", "GH-04",
]

HEADLINE_POOL: dict[str, list[str]] = {
    "LK-04": [
        ".env나 .git을 웹에 통째로 올려놨네. 문 활짝 열어놓고 장사할 셈이야?",
        "서버 설정 파일이 브라우저에서 그냥 열려. 배포 즉시 내려.",
    ],
    "LK-05": [
        "브라우저 안전장치 끄고 API 키 넘겼네. 소스 보기 한 번이면 끝장.",
        "SSR 데이터에 비밀 키가 통째로 묻어 나와. 당장 서버로 빼.",
    ],
    "LK-03": [
        "API 키를 대문에 붙여놨네. 내일 청구서 기대해.",
        "번들에 비밀을 박아놓고 배포하려고? 털리는 건 10분이면 돼.",
        "소스맵까지 공개라니, 네 코드는 이제 모두의 것이다.",
    ],
    "CR-01": [
        "결제 버튼 연타 한 번에 주문 폭탄. 환불 지옥 예약 완료.",
        "버튼 잠금이 없어서 광클 한 번이면 DB가 쓰레기장 된다.",
    ],
    "CR-02": [
        "입력창에 글 좀 길게 쳤다고 앱이 뻗네. 진상 한 명이면 끝이야.",
        "이모지 몇 개에 런타임 에러라니. 404 부적 붙이고 간다.",
    ],
    "CR-03": [
        "공유하면 썸네일부터 깨져. 첫인상에서 이미 사망.",
        "깨진 이미지에 빈 공유 카드. 링크 뿌리는 순간 망신이다.",
    ],
    "CR-04": [
        "에러 화면에 서버 스택 트레이스가 그대로 뜨네. 내부 구조 자랑 중이야?",
        "DB·파일 경로 에러를 유저한테 보여주고 있어. 디버그 모드 꺼.",
    ],
    "CR-05": [
        "정상 값을 넣었는데도 버튼이 껍데기네. 핵심 기능부터 연결해.",
        "계산 결과가 NaN으로 터지잖아. 유저가 쓰는 순간 바로 나간다.",
    ],
    "LK-06": [
        "보안 헤더도 없고 잠금장치도 헐거워. 기본 방어막부터 채워.",
        "클릭재킹·보안 헤더 구멍 뚫렸네. 기본 응답 헤더 설정부터 막아.",
    ],
    "LK-01": [
        "같은 API를 계속 두드리네. 서버비가 새고 있어.",
        "useEffect가 폭주 중이야. 방문자 늘면 청구서도 같이 는다.",
    ],
    "LK-02": [
        "이미지 하나가 MB 단위네. 데이터 요금은 유저가 낸다고 생각했지?",
        "첫 화면이 너무 무거워. 트래픽 비용만 줄줄 샌다.",
    ],
    "BN-01": [
        "손가락 굵은 유저는 버튼 누르다 다 튕겨나간다.",
        "폰에서 보면 화면이 삐져나와. 유저 대부분이 폰인데.",
    ],
    "BN-02": [
        "들어오자마자 팝업으로 길막. 3초 안에 뒤로가기 각.",
        "첫 화면 반을 팝업이 먹었어. 닫기 전에 나간다.",
    ],
    "BN-03": [
        "느린 망에선 한참 백지야. 지하철 유저는 다 떠난다.",
        "3G에서 한참 아무것도 안 떠. 로딩 화면이라도 줘.",
    ],
    "GH-01": [
        "레포에 비밀 키를 그대로 커밋했네. 당장 폐기해.",
        "소스코드에 API 키가 생으로 박혀 있어.",
    ],
    "GH-02": [
        "안 쓰는 파일이랑 커밋 쓰레기가 수북하네.",
        "고아 파일에 백업까지, 대청소부터 해.",
    ],
    "GH-03": [
        "미사용 패키지에 console.log가 줄줄 새네.",
        "안 쓰는 패키지랑 디버그 로그부터 걷어내.",
    ],
    "GH-04": [
        "프로덕션 코드에 localhost랑 더미가 남았네.",
        "로컬 주소 하드코딩에 TODO가 아직 그대로야.",
    ],
    "GH-05": [
        "한 파일이 너무 비대하거나 위험 패턴이 있어.",
        "브라우저 코드에 위험 패턴이 섞여. 구조 쪼개.",
    ],
    "LK-07": [
        "Supabase 테이블에 RLS 자물쇠가 빠졌어. DB 통째로 열릴 판이야.",
        "SQL에 행 수준 보안(RLS)이 없어. 비로그인도 다 읽어가.",
    ],
    "LK-08": [
        "인증도 제한도 없는 LLM API가 열려 있어. 내일 과금 폭탄 각.",
        "AI 호출 라우트에 잠금장치가 없어. 남이 네 키로 AI 공짜로 쓴다.",
    ],
    "LK-09": [
        "어드민 문이 열려 있거나 프론트에서 관리자 권한을 바꾸고 있어.",
        "숨겨둔 어드민 경로가 그냥 열려. 로그인부터 걸어.",
    ],
    "LK-10": [
        "결제 시크릿 키가 새거나 테스트 키가 상용에 남아 있어.",
        "PG 결제 키 설정이 꼬였어. 테스트 키랑 승인 검증부터 확인해.",
    ],
    "BN-04": [
        "다크모드 켜면 글씨가 배경에 먹혀서 안 보여.",
        "밤에 다크모드로 들어온 유저 눈앞이 깜깜하다.",
    ],
    "GR-01": [
        "카톡·SNS에 링크 올리면 썸네일이 안 뜨거나 깨져.",
        "공유 미리보기가 비어 있어. 클릭률 절반 날리고 시작하네.",
    ],
    "GR-02": [
        "검색 봇을 막아뒀거나 404 처리가 빠져 있어.",
        "robots.txt나 noindex 때문에 구글 검색에 아예 안 뜰 판이야.",
    ],
    "LG-01": [
        "개인정보 받으면서 약관도 없고 마케팅 동의를 강제로 묶었네.",
        "회원가입 폼에 개인정보처리방침이나 실제 동작이 빠져 있어.",
    ],
    "LK-11": [
        "Server Action에 로그인 검사가 없네. 폼 요청만 날리면 DB가 그대로 바뀐다.",
        "'use server' 변경 함수에 인증 잠금이 빠져 있어. 아무나 데이터 갈아엎는다.",
    ],
    "GH-06": [
        "알려진 치명 CVE 취약점이나 오타 패키지가 들어있네. 버전부터 당장 올려.",
        "미들웨어 우회나 악성 오타 패키지가 끼어 있어. 배포 전에 의존성부터 갈아.",
    ],
}

GH05_WARNING_HEADLINES = [
    "한 파일에 코드가 너무 몰렸어. 모듈 좀 쪼개자.",
    "600줄 넘는 괴물 파일 발견. 구조부터 나눠.",
]

LK08_LOOP_HEADLINES = [
    "useEffect 의존성 배열이 빠져 API가 중복 호출될 수 있어.",
    "useEffect 안의 네트워크 호출에 의존성 배열이 누락됐어.",
]

SPARED_CLEAN = [
    "오늘은 살려둔다. 배포 버튼 눌러.",
    "털어봤는데 안 터지네. 아쉽지만 통과.",
]

SPARED_SLOP = [
    "살려는 준다. 근데 AI가 만든 티가 너무 난다.",
    "안 죽는 건 인정. 디자인에서 AI 냄새 좀 빼.",
]

SPARED_HYGIENE = [
    "실서비스는 합격. 레포 안쪽 군살만 가볍게 정리해.",
    "겉도 보안도 멀쩡해. 안 쓰는 파일·긴 파일만 나중에 치워.",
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
    "BN-01": 6, "BN-02": 7, "BN-03": 7, "BN-04": 6,
    "GR-01": 4, "GR-02": 5, "LG-01": 6,
    "GH-01": 18, "GH-02": 4, "GH-03": 5, "GH-04": 7, "GH-05": 14, "GH-06": 18,
}


def _base25_deduction(
    f: CheckFinding, has_auth: bool = False, has_backend: bool = False
) -> int:
    """Fine-grained deduction in 25-point pillar units."""
    if f.severity == "critical":
        return 18 if f.code in SECURITY_DOA_CODES else 14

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
    if f.code == "BN-02":
        m = re.search(r"(\d+)%", f.metric or f.detail or "")
        return 7 if (m and int(m.group(1)) >= 50) else 5
    if f.code in ("BN-03", "LK-02"):
        txt = f"{f.metric or ''} {f.detail or ''}"
        if "심각" in txt or "미렌더링" in txt:
            return 7
        if "경미" in txt:
            return 3
        return 5
    if f.code == "BN-01":
        d = f.detail or ""
        if "넘침" in d or "이탈" in d:
            return 6
        m = re.search(r"(\d+)건", d)
        return 5 if (m and int(m.group(1)) >= 3) else 3
    if f.code == "LG-01":
        return 6
    if f.code == "BN-04":
        m = re.search(r"(\d+)곳", f.detail or "")
        return 6 if (m and int(m.group(1)) >= 5) else 3
    if f.code == "GR-02":
        return 3 if "404" in (f.metric or f.detail or "") and "차단" not in (f.detail or "") else 5
    if f.code == "GR-01":
        return 4
    return 5


def _score_pillar(
    key: str,
    label: str,
    items: list[CheckFinding],
    max_score: int,
    has_auth: bool = False,
    has_backend: bool = False,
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
        d_sum += float(_base25_deduction(f, has_auth=has_auth, has_backend=has_backend))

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
) -> tuple[list[PillarScore], float]:
    design_tone = "ok" if design_score >= 8 else ("info" if design_score >= 5 else ("warn" if design_score >= 3 else "danger"))
    design_pillar = PillarScore(key="design", label="디자인·개성", score=design_score, max_score=10, tone=design_tone)

    if scan_mode == "repo":
        sec_items = [f for f in modules.repo if f.code in REPO_SEC_CODES]
        code_items = [f for f in modules.repo if f.code not in REPO_SEC_CODES]
        p_sec, s_sec = _score_pillar("leak", "보안·시크릿", sec_items, 60, has_auth, has_backend)
        p_code, s_code = _score_pillar("repo", "코드 품질", code_items, 40, has_auth, has_backend)
        return [p_sec, p_code], round(s_sec + s_code, 1)

    if modules.repo or scan_mode == "deep":
        repo_sec = [f for f in modules.repo if f.code in REPO_SEC_CODES]
        repo_code = [f for f in modules.repo if f.code not in REPO_SEC_CODES]
        specs = [
            ("leak", "보안", modules.leak + repo_sec, 30),
            ("crash", "안정성", modules.crash, 25),
            ("bounce", "속도·UX", modules.bounce, 20),
            ("repo", "소스·정리", repo_code, 15),
        ]
    else:
        specs = [
            ("leak", "보안", modules.leak, 35),
            ("crash", "안정성", modules.crash, 30),
            ("bounce", "속도·UX", modules.bounce, 25),
        ]

    pillars: list[PillarScore] = []
    exact_sum = float(design_score)
    for k, lbl, items, w in specs:
        ps, sp = _score_pillar(k, lbl, items, w, has_auth, has_backend)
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
) -> Verdict:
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
        if failed[0].code == "GH-05" and failed[0].severity == "warning":
            headline = _pick(GH05_WARNING_HEADLINES, seed)
        elif failed[0].code == "LK-08" and failed[0].severity == "warning":
            headline = _pick(LK08_LOOP_HEADLINES, seed)
        else:
            pool = HEADLINE_POOL.get(failed[0].code)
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
        modules, design_score=design_score, has_auth=has_auth, has_backend=has_backend, scan_mode=scan_mode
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
