from backend.models import ModulesResult, Verdict, WasteEstimate

DOA_CODES = {"CR-01", "CR-02", "CR-03", "LK-03"}
BLEEDING_CODES = {"LK-01", "LK-02", "BN-01", "BN-02", "BN-03"}

HEADLINES = {
    "DOA": "이대로 열면 10분 만에 저승행이야. 404 부적 붙이고 간다.",
    "BLEEDING": "죽진 않는데 네 통장이랑 유저가 먼저 말라죽겠네.",
    "SPARED": "오늘은 살려둔다. 배포 버튼 눌러.",
}


def compute_verdict(
    modules: ModulesResult,
    slop_score: int,
    extra_api_calls: int,
    wasted_bandwidth_gb: float,
) -> Verdict:
    all_findings = modules.crash + modules.leak + modules.bounce
    failed_codes = {f.code for f in all_findings if not f.passed}

    if failed_codes & DOA_CODES:
        grade = "DOA"
    elif failed_codes & BLEEDING_CODES:
        grade = "BLEEDING"
    else:
        grade = "SPARED"

    return Verdict(
        grade=grade,
        headline=HEADLINES[grade],
        slop_score=max(0, min(100, slop_score)),
        estimated_waste_per_1k_visitors=WasteEstimate(
            extra_api_calls=extra_api_calls,
            wasted_bandwidth_gb=wasted_bandwidth_gb,
        ),
    )
