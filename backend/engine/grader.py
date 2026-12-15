import zlib

from backend.models import KeyStat, ModulesResult, Verdict, WasteEstimate

DOA_CODES = {"CR-01", "CR-02", "CR-03", "LK-03", "LK-04", "LK-05"}
BLEEDING_CODES = {"CR-04", "CR-05", "LK-01", "LK-02", "LK-06", "BN-01", "BN-02", "BN-03"}

CRITICAL_PENALTY = {"LK-04": 45, "LK-05": 45, "LK-03": 45, "CR-01": 30, "CR-02": 30, "CR-03": 30, "CR-05": 30}
WARNING_PENALTY = {
    "LK-03": 24,
    "CR-04": 20,
    "LK-01": 20,
    "CR-05": 18,
    "LK-02": 18,
    "CR-02": 16,
    "CR-03": 14,
    "BN-01": 14,
    "BN-02": 14,
    "BN-03": 14,
}
SECURITY_DOA_CODES = {"LK-03", "LK-04", "LK-05"}
SECURITY_DOA_SCORE_CAP = 30
DOA_SCORE_CAP = 38
SCORE_PERCENT_CURVE = [(100, 1), (92, 8), (82, 28), (70, 48), (55, 68), (40, 82), (25, 92), (0, 99)]

HEADLINES = {
    "DOA": "이대로 열면 10분 만에 저승행이야. 404 부적 붙이고 간다.",
    "BLEEDING": "죽진 않는데 네 통장이랑 유저가 먼저 말라죽겠네.",
    "SPARED": "오늘은 살려둔다. 배포 버튼 눌러.",
}

PRIORITY = ["LK-04", "LK-05", "LK-03", "CR-01", "CR-02", "CR-03", "CR-05", "CR-04", "LK-06", "LK-01", "LK-02", "BN-02", "BN-01", "BN-03"]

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
}

SPARED_CLEAN = [
    "오늘은 살려둔다. 배포 버튼 눌러.",
    "털어봤는데 안 터지네. 아쉽지만 통과.",
]

SPARED_SLOP = [
    "살려는 준다. 근데 AI가 만든 티가 너무 난다.",
    "안 죽는 건 인정. 디자인에서 AI 냄새 좀 빼.",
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
) -> Verdict:
    slop = max(0, min(100, slop_score))
    all_findings = modules.crash + modules.leak + modules.bounce

    # Severity-driven DOA supports split critical vs warning checks (CR-02, CR-03, CR-05, LK-03)
    if any(not f.passed and f.severity == "critical" for f in all_findings):
        grade = "DOA"
    elif any(not f.passed for f in all_findings):
        grade = "BLEEDING"
    else:
        grade = "SPARED"

    priority_idx = {c: i for i, c in enumerate(PRIORITY)}
    failed = sorted(
        [f for f in all_findings if not f.passed and f.code in priority_idx],
        key=lambda f: (0 if f.severity == "critical" else 1, priority_idx[f.code]),
    )

    if failed:
        pool = HEADLINE_POOL.get(failed[0].code)
        headline = _pick(pool, seed) if pool else HEADLINES[grade]
    else:
        headline = _pick(SPARED_SLOP if slop >= 50 else SPARED_CLEAN, seed)

    key_stats: list[KeyStat] = []
    critical_count = sum(1 for f in all_findings if not f.passed and f.severity == "critical")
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

    total = len(all_findings)
    passed_cnt = sum(1 for f in all_findings if f.passed)
    if len(key_stats) < 3:
        key_stats.append(KeyStat(label="핵심 검사 통과", value=f"{passed_cnt}/{total}", tone="muted"))
    if len(key_stats) < 3 and duration_sec > 0:
        key_stats.append(KeyStat(label="스캔 소요", value=f"{duration_sec:.1f}초", tone="muted"))
    if len(key_stats) < 3:
        key_stats.append(KeyStat(label="외부 쓰기 차단", value=f"{intercepted_writes}건 안전 차단", tone="muted"))

    site_profile = "인증·백엔드 앱" if has_auth else ("데이터·폼 앱" if has_backend else "정적·랜딩 앱")
    survival_score = _compute_survival_score(all_findings, grade, has_auth=has_auth, has_backend=has_backend)
    top_percent = _score_to_top_percent(survival_score)

    return Verdict(
        grade=grade,
        headline=headline,
        slop_score=slop,
        survival_score=survival_score,
        top_percent=top_percent,
        site_profile=site_profile,
        estimated_waste_per_1k_visitors=WasteEstimate(
            extra_api_calls=extra_api_calls,
            wasted_bandwidth_gb=wasted_bandwidth_gb,
        ),
        key_stats=key_stats[:3],
    )
