import re
from urllib.parse import urljoin

import httpx
from playwright.async_api import Page

from backend.guards.domain_guard import check_url_sync
from backend.models import CheckFinding

SECRET_PATTERNS = [
    ("OpenAI/Stripe 키", re.compile(r"sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}")),
    ("Google API 키", re.compile(r"AIza[0-9A-Za-z_-]{35}")),
    ("GitHub 토큰", re.compile(r"ghp_[A-Za-z0-9]{20,}")),
    ("Supabase service_role", re.compile(r"service_role[\"'\s:=]+[A-Za-z0-9._-]{20,}")),
    ("AWS 액세스 키", re.compile(r"AKIA[0-9A-Z]{16}")),
]

SOURCEMAP_RE = re.compile(r"//[#@]\s*sourceMappingURL=([^\s'\"`]+)")


def _mask_secret(raw: str) -> str:
    if len(raw) <= 10:
        return raw[:3] + "****"
    return raw[:7] + "****" + raw[-3:]


async def run_leak_checks(page: Page, ctx) -> tuple[list[CheckFinding], int, float]:
    """Run LK-01, LK-02, LK-03 and return findings plus (extra_api_calls, wasted_bandwidth_gb)."""
    findings: list[CheckFinding] = []

    # LK-01: Repeated API calls within first 5s of load
    first_ts = ctx.api_requests[0]["ts"] if ctx.api_requests else 0.0
    counts: dict[str, int] = {}
    for req in ctx.api_requests:
        if req["ts"] - first_ts <= 5.5:
            key = f"{req['method']} {req['normalized_endpoint']}"
            counts[key] = counts.get(key, 0) + 1

    repeated = {k: v for k, v in counts.items() if v >= 3}
    extra_calls_per_visit = sum(v - 1 for v in repeated.values())
    extra_api_calls_1k = extra_calls_per_visit * 1000

    if repeated:
        worst_ep, worst_cnt = max(repeated.items(), key=lambda x: x[1])
        findings.append(
            CheckFinding(
                code="LK-01",
                passed=False,
                severity="warning",
                title="API 중복 호출 누수",
                detail=(
                    f"초기 로드 5초 내 '{worst_ep}' 요청이 {worst_cnt}회 반복 호출되었습니다. "
                    f"(방문자 1,000명당 +{extra_api_calls_1k:,}회 초과 호출)"
                ),
                evidence_selector=worst_ep,
            )
        )
    else:
        findings.append(
            CheckFinding(
                code="LK-01",
                passed=True,
                severity="warning",
                title="API 중복 호출 누수",
                detail="초기 로드 5초 내 3회 이상 반복 호출된 API가 없습니다.",
            )
        )

    # LK-02: Oversized single image (>1.5MB) or initial transfer (>8MB)
    image_limit = int(1.5 * 1024 * 1024)
    total_limit = 8 * 1024 * 1024
    bloated_imgs = [
        r for r in ctx.responses
        if r["resource_type"] == "image" and r["size_bytes"] > image_limit
    ]
    total_bytes = ctx.total_bytes
    wasted_bytes = 0
    if bloated_imgs:
        wasted_bytes += sum(max(0, r["size_bytes"] - 300 * 1024) for r in bloated_imgs)
    if total_bytes > total_limit:
        wasted_bytes = max(wasted_bytes, total_bytes - total_limit)

    wasted_gb_1k = round((wasted_bytes * 1000) / (1024 ** 3), 2) if wasted_bytes > 0 else 0.0

    if bloated_imgs or total_bytes > total_limit:
        worst_img = max(bloated_imgs, key=lambda r: r["size_bytes"]) if bloated_imgs else None
        if worst_img:
            mb = round(worst_img["size_bytes"] / (1024 * 1024), 2)
            msg = (
                f"단일 이미지({mb}MB)가 1.5MB 한도를 초과했습니다. "
                f"(방문자 1,000명당 약 {wasted_gb_1k}GB 트래픽 낭비)"
            )
            sel = worst_img["url"]
        else:
            mb = round(total_bytes / (1024 * 1024), 2)
            msg = (
                f"초기 총 전송량({mb}MB)이 8MB 상한을 초과했습니다. "
                f"(방문자 1,000명당 약 {wasted_gb_1k}GB 트래픽 낭비)"
            )
            sel = "document"
        findings.append(
            CheckFinding(
                code="LK-02",
                passed=False,
                severity="warning",
                title="비만 에셋 트래픽 폭탄",
                detail=msg,
                evidence_selector=sel,
            )
        )
    else:
        findings.append(
            CheckFinding(
                code="LK-02",
                passed=True,
                severity="warning",
                title="비만 에셋 트래픽 폭탄",
                detail="1.5MB 초과 이미지 및 8MB 초과 초기 전송량이 없습니다.",
            )
        )

    # LK-03: Exposed API secrets in JS bundles or public .js.map
    leaked_items: list[str] = []
    leak_sel = None

    for bundle in ctx.js_bundles:
        text = bundle["text"]
        for label, pat in SECRET_PATTERNS:
            m = pat.search(text)
            if m:
                leaked_items.append(f"{label}({_mask_secret(m.group(0))})")
                leak_sel = leak_sel or bundle["url"]

        sm = SOURCEMAP_RE.search(text)
        map_candidates = []
        if sm:
            map_candidates.append(urljoin(bundle["url"], sm.group(1)))
        elif bundle["url"].endswith(".js"):
            map_candidates.append(bundle["url"] + ".map")

        for map_url in map_candidates[:1]:
            allow_probe = ctx.allow_internal_demo and map_url.startswith(ctx.demo_origin)
            if not allow_probe:
                allow_probe = check_url_sync(map_url).allowed
            if not allow_probe:
                continue
            try:
                async with httpx.AsyncClient(timeout=2.0, follow_redirects=False, trust_env=False) as client:
                    resp = await client.get(map_url)
                    if resp.status_code == 200 and len(resp.text) > 10:
                        leaked_items.append("소스맵(.js.map) 200 OK 공개 노출")
                        leak_sel = leak_sel or map_url
            except Exception:
                pass

    if leaked_items:
        findings.append(
            CheckFinding(
                code="LK-03",
                passed=False,
                severity="critical",
                title="시크릿·소스맵 노출",
                detail=" · ".join(dict.fromkeys(leaked_items)) + " 적발되었습니다.",
                evidence_selector=leak_sel,
            )
        )
    else:
        findings.append(
            CheckFinding(
                code="LK-03",
                passed=True,
                severity="critical",
                title="시크릿·소스맵 노출",
                detail="클라이언트 JS 번들에서 노출된 API 키나 .js.map 소스맵이 발견되지 않았습니다.",
            )
        )

    return findings, extra_api_calls_1k, wasted_gb_1k
