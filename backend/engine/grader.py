import zlib

from backend.models import CheckFinding, KeyStat, ModulesResult, PillarScore, Verdict, WasteEstimate

DOA_CODES = {"CR-01", "CR-02", "CR-03", "LK-03", "LK-04", "LK-05", "LK-07", "LK-08", "LK-09", "LK-10", "GH-01"}
BLEEDING_CODES = {"CR-04", "CR-05", "LK-01", "LK-02", "LK-06", "LK-08", "LK-10", "BN-01", "BN-02", "BN-03", "BN-04", "GR-01", "GR-02", "LG-01", "GH-02", "GH-03", "GH-04", "GH-05"}

CRITICAL_PENALTY = {
    "LK-04": 45, "LK-05": 45, "LK-03": 45, "LK-07": 45, "LK-08": 40, "LK-09": 40, "LK-10": 45,
    "GH-01": 45, "GH-05": 35, "CR-01": 30, "CR-02": 30, "CR-03": 30, "CR-05": 30,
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
SECURITY_DOA_CODES = {"LK-03", "LK-04", "LK-05", "LK-07", "LK-08", "LK-09", "LK-10", "GH-01"}
SECURITY_DOA_SCORE_CAP = 30
DOA_SCORE_CAP = 38
SCORE_PERCENT_CURVE = [(100, 1), (92, 8), (82, 28), (70, 48), (55, 68), (40, 82), (25, 92), (0, 99)]

HEADLINES = {
    "DOA": "이대로 열면 10분 만에 저승행이야. 404 부적 붙이고 간다.",
    "BLEEDING": "죽진 않는데 네 통장이랑 유저가 먼저 말라죽겠네.",
    "SPARED": "오늘은 살려둔다. 배포 버튼 눌러.",
}

PRIORITY = [
    "LK-04", "LK-05", "LK-03", "LK-07", "LK-09", "LK-10", "LK-08", "GH-01",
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
}

GH05_WARNING_HEADLINES = [
    "한 파일에 코드가 너무 몰렸어. 모듈 좀 쪼개자.",
    "600줄 넘는 괴물 파일 발견. 구조부터 나눠.",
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


def _score_pillar(
    key: str,
    label: str,
    items: list[CheckFinding],
    has_auth: bool = False,
    has_backend: bool = False,
) -> PillarScore:
    """Compute unified 25-point score for one pillar with gentle (-2, max -6) hygiene deduction."""
    score = 25
    hygiene_deduct = 0
    has_critical = False
    has_warning = False
    has_hygiene = False

    for f in items:
        if f.passed:
            continue
        if f.axis == "hygiene":
            has_hygiene = True
            hygiene_deduct = min(6, hygiene_deduct + 2)
            continue
        if f.severity == "critical":
            has_critical = True
            if key == "crash":
                score -= 12
            elif key == "leak":
                score -= 15
            elif key == "repo":
                score -= 16
            else:
                score -= 12
        elif f.severity == "warning":
            has_warning = True
            if key == "crash":
                score -= 6
            elif key == "leak":
                if f.code == "LK-06":
                    score -= 7 if (has_auth or has_backend) else 4
                else:
                    score -= 6
            elif key == "bounce":
                score -= 8
            elif key == "repo":
                score -= 8

    score = max(0, min(25, score - hygiene_deduct))
    tone = "danger" if has_critical else ("warn" if has_warning else ("info" if has_hygiene else "ok"))
    return PillarScore(key=key, label=label, score=score, max_score=25, tone=tone)


def _compute_pillar_scores(
    modules: ModulesResult,
    has_auth: bool = False,
    has_backend: bool = False,
    scan_mode: str = "quick",
) -> tuple[list[PillarScore], int]:
    if scan_mode == "repo":
        repo_pillar = _score_pillar("repo", "소스·정리", modules.repo, has_auth, has_backend)
        total_score = round((repo_pillar.score / 25.0) * 100)
        return [repo_pillar], max(0, min(100, total_score))

    pillars = [
        _score_pillar("crash", "안정성", modules.crash, has_auth, has_backend),
        _score_pillar("leak", "보안", modules.leak, has_auth, has_backend),
        _score_pillar("bounce", "속도·UX", modules.bounce, has_auth, has_backend),
    ]
    if modules.repo:
        pillars.append(_score_pillar("repo", "소스·정리", modules.repo, has_auth, has_backend))
        total_score = sum(p.score for p in pillars)
    else:
        total_score = round((sum(p.score for p in pillars) / 75.0) * 100)
    return pillars, max(0, min(100, total_score))


def _compute_benchmark(
    grade: str,
    site_profile: str,
    release_warn_count: int,
    applicable_count: int,
    slop: int,
    has_security_critical: bool,
    auth_wall_detected: bool,
    scan_mode: str,
    hygiene_issue_count: int,
) -> tuple[str, str]:
    """Weight-class-capped commercial benchmark comparison (Axis A only)."""
    if scan_mode == "repo":
        if grade == "DOA":
            return (
                "레포 공개 금지 (시크릿·위험 코드)",
                "퍼블릭 레포에 시크릿이나 치명 위험 코드가 있어. 당장 키 폐기하고 수정해.",
            )
        if grade == "BLEEDING":
            return (
                "배포 전 코드 수리 필요",
                "실서비스에서 터질 만한 코드 위험이 남았어. 1단계 패치부터 복붙해.",
            )
        if hygiene_issue_count > 0:
            return (
                "코드 기본기 합격 (정리 추천)",
                "치명적 보안 구멍은 없어! 레포 안쪽 군살만 가볍게 정리하면 깔끔해.",
            )
        return (
            "배포 준비 완료 (코드 합격)",
            "시크릿 유출도 위험 패턴도 깔끔 통과! 이제 배포해서 URL 검사까지 돌려봐.",
        )

    if site_profile == "정적·랜딩 앱":
        if grade == "DOA":
            return (
                "로컬 HTML 연습장급",
                "기능도 없는데 치명 결함부터 터졌어. 배포 전에 바로 막아.",
            )
        if grade == "BLEEDING":
            return (
                "깨진 노션 공유 링크급",
                "기능도 적은데 모바일·공유 카드가 삐걱거려. 단톡방 올리기 전에 고쳐.",
            )
        if applicable_count <= 8:
            return (
                "디지털 명함 · 티저 전단지급",
                "터질 DB도, 돈 샐 API도 없어서 통과. 아직 '웹서비스'보단 예쁜 인터넷 전단지야.",
            )
        return (
            "노션 · 스플라인 홍보 랜딩급",
            "홍보용 랜딩치고 모바일·OG까지 칼각이네. 간판은 합격이니 본 기능을 붙여봐.",
        )

    if site_profile == "데이터·폼 앱":
        if grade == "DOA":
            return (
                "로컬 PC 봉인 권장",
                "상용 서비스 기본기 미달. 버튼 한 번 잘못 누르면 앱이 뻗거나 털릴 수준이야.",
            )
        if grade == "BLEEDING":
            return (
                "지인 단톡방 베타급",
                "핵심은 도는데 실유저 받기엔 경고가 남았어. 1단계 패치부터 복붙해.",
            )
        if hygiene_issue_count > 0:
            return (
                "타입폼 · 당근 동네홍보급 (내부 정리 권장)",
                "실서비스 동작·보안은 깔끔 통과! 레포 안쪽 군살만 정리하면 완성.",
            )
        return (
            "타입폼 · 당근 동네홍보급",
            "광클·입력 폭탄·모바일 속도까지 깔끔 통과! 오늘 바로 홍보 돌려도 될 실전 체급.",
        )

    # 인증·백엔드 앱 (헤비급)
    if grade == "DOA":
        if has_security_critical:
            return (
                "로컬 PC 봉인 권장",
                "토스·노션 옆은커녕 배포 10분 만에 털릴 상태. 당장 내 컴퓨터로 대피해.",
            )
        return (
            "로컬 PC 봉인 권장",
            "상용 서비스 기본기 미달. 버튼 한 번 잘못 누르면 앱이 뻗는 수준이야.",
        )
    if grade == "BLEEDING":
        if release_warn_count >= 3:
            return (
                "해커톤 발표 3분 컷",
                "발표 데모는 버티겠는데, 실유저 100명 들어오면 여기저기 삐걱거릴 상태야.",
            )
        return (
            "지인 단톡방 베타급",
            "지인 공유까진 OK. 남은 경고 1~2개만 막으면 상용 출시 가능해.",
        )
    if auth_wall_detected and scan_mode == "quick":
        return (
            "대문 경비실만 토스급 (내부 미검증)",
            "로비는 완벽한데 로그인 벽 뒤는 못 봤어. GitHub 레포까지 넣어 정밀 검사해봐.",
        )
    if hygiene_issue_count > 0:
        return (
            "토스 · 배민 미니앱급 (내부 정리 권장)",
            "안정성·보안·속도는 상용급 통과! 레포 안쪽 군살만 정리하면 유지보수까지 완벽해.",
        )
    if slop >= 50:
        return (
            "상용급 기본기 (AI 향 첨부)",
            "동작·보안은 상용급 통과! 디자인에서 AI 냄새만 살짝 빼면 완성.",
        )
    return (
        "토스 · 배민 미니앱급 상용 출시 가능",
        "토스·노션 부럽지 않은 탄탄한 기본기. 배포 버튼 눌러도 인정.",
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
    survival_score = _compute_survival_score(release_findings, grade, has_auth=has_auth, has_backend=has_backend)
    top_percent = _score_to_top_percent(survival_score)
    has_security_critical = any(
        not f.passed and f.severity == "critical" and f.code in SECURITY_DOA_CODES
        for f in release_findings
    )
    release_warn_count = sum(1 for f in release_findings if not f.passed and f.severity == "warning")
    benchmark_tier, benchmark_comment = _compute_benchmark(
        grade=grade,
        site_profile=site_profile,
        release_warn_count=release_warn_count,
        applicable_count=applicable_count,
        slop=slop,
        has_security_critical=has_security_critical,
        auth_wall_detected=auth_wall_detected,
        scan_mode=scan_mode,
        hygiene_issue_count=hygiene_issue_count,
    )

    pillar_scores, total_score = _compute_pillar_scores(
        modules, has_auth=has_auth, has_backend=has_backend, scan_mode=scan_mode
    )

    return Verdict(
        grade=grade,
        headline=headline,
        slop_score=slop,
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
