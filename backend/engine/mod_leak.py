import asyncio
import base64
import json
import re
from typing import Optional
from urllib.parse import urljoin, urlparse

import httpx
from playwright.async_api import Page

from backend.guards.domain_guard import check_url_sync, resolve_and_check_host
from backend.models import CheckFinding

ANALYTICS_DOMAINS = (
    "posthog",
    "sentry",
    "google-analytics",
    "googletagmanager",
    "vercel/insights",
    "/_vercel/insights",
    "clarity.ms",
    "amplitude",
    "mixpanel",
    "plausible",
)

SERVER_SECRET_PATTERNS = [
    ("OpenAI/Stripe 키", re.compile(r"sk-(?:proj-|live-|test-)[A-Za-z0-9_-]{16,}")),
    ("OpenAI 레거시 키", re.compile(r"\bsk-[A-Za-z0-9]{32,}\b")),
    ("Stripe 라이브 키", re.compile(r"\b(?:sk|rk)_live_[0-9a-zA-Z]{24,}\b")),
    ("Anthropic API 키", re.compile(r"\bsk-ant-api03-[A-Za-z0-9_-]{20,}\b")),
    ("Supabase 시크릿 키", re.compile(r"\bsb_secret_[A-Za-z0-9_-]{20,}\b")),
    ("GitHub 토큰", re.compile(r"\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{22,})\b")),
    ("Supabase service_role 리터럴", re.compile(r"service_role[\"'\s:=]+[A-Za-z0-9._-]{20,}")),
    ("AWS 액세스 키", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
]

ADMIN_PATH_RE = re.compile(r"""['"](/(?:admin|backoffice|dashboard/admin))['"]""")
ADMIN_MUTATION_RE = re.compile(r"""\.update\(\s*\{[^}]*\b(?:is_admin|role\s*:\s*['"]admin['"])""")
PG_SECRET_PATTERNS = (
    ("Stripe Live Secret", re.compile(r"\b(?:sk_live|rk_live)_[A-Za-z0-9]{16,}\b")),
    ("Toss Secret Key", re.compile(r"\b(?:live_sk|live_gsk|test_sk|test_gsk)_[A-Za-z0-9]{10,}\b")),
)
PG_TEST_CLIENT_PATTERNS = (
    ("Stripe Test Key", re.compile(r"\bpk_test_[A-Za-z0-9]{16,}\b")),
    ("Toss Test Client Key", re.compile(r"\b(?:test_ck|test_gck)_[A-Za-z0-9]{10,}\b")),
    ("PortOne/Kakao Test CID", re.compile(r"\b(?:TC0ONETIME|INIpayTest)\b")),
)

JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b")
AIZA_RE = re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")
GEMINI_CONTEXT_RE = re.compile(
    r"generativelanguage\.googleapis\.com|@google/genai|GEMINI_API_KEY|GoogleGenerativeAI"
)
SOURCEMAP_RE = re.compile(r"//[#@]\s*sourceMappingURL=([^\s'\"`]+)")

ENV_LINE_RE = re.compile(r"^\s*([A-Z0-9_]{3,})\s*=\s*\S+", re.MULTILINE)
ENV_SENSITIVE_KEY_RE = re.compile(r"SECRET|KEY|PASSWORD|DATABASE_URL|TOKEN|PRIVATE")
GIT_SHA_RE = re.compile(r"^[0-9a-fA-F]{40,64}$")

DANGEROUS_BROWSER_RE = re.compile(r"dangerouslyAllowBrowser\s*:\s*true")
SSR_SECRET_KEY_RE = re.compile(
    r"(?:secret|private_key|service_role|password_hash|access_token|db_url|database_url|api_secret)",
    re.IGNORECASE,
)
PLACEHOLDER_VAL_RE = re.compile(r"^(?:example|placeholder|your_|dummy|xxxx|changeme|test)", re.IGNORECASE)
AUTH_COOKIE_NAME_RE = re.compile(r"^(?:__Host-|__Secure-)?[^=]*(?:session|token|auth|sid|jwt)[^=]*=", re.IGNORECASE)


def _mask_secret(raw: str) -> str:
    if len(raw) <= 10:
        return raw[:3] + "****"
    return raw[:7] + "****" + raw[-3:]


def _decode_jwt_role(token: str) -> str:
    try:
        payload_b64 = token.split(".")[1]
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        obj = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8", errors="ignore"))
        return str(obj.get("role", ""))
    except Exception:
        return ""


async def _probe_sourcemap(client: httpx.AsyncClient, map_url: str, ctx) -> tuple[str, str] | None:
    allow_probe = (ctx.allow_internal_demo and map_url.startswith(ctx.demo_origin)) or getattr(
        getattr(ctx, "policy", None), "allow_private_ip", False
    )
    if not allow_probe:
        allow_probe = check_url_sync(map_url).allowed
    if not allow_probe:
        return None
    try:
        resp = await client.get(map_url)
        if resp.status_code != 200:
            return None
        ctype = resp.headers.get("content-type", "").lower()
        if "text/html" in ctype:
            return None
        data = json.loads(resp.text)
        if isinstance(data, dict) and data.get("version") == 3 and "mappings" in data:
            sc_list = data.get("sourcesContent")
            if isinstance(sc_list, list) and sc_list:
                combined = "\n".join(s for s in sc_list if isinstance(s, str))[:512 * 1024]
                for _, pat in SERVER_SECRET_PATTERNS:
                    if pat.search(combined):
                        return ("map_secret", map_url)
                for jm in JWT_RE.finditer(combined):
                    if _decode_jwt_role(jm.group(0)) == "service_role":
                        return ("map_secret", map_url)
                if GEMINI_CONTEXT_RE.search(combined) and AIZA_RE.search(combined):
                    return ("map_secret", map_url)
            return ("map_plain", map_url)
    except Exception:
        pass
    return None


async def _probe_sensitive_file(client: httpx.AsyncClient, url: str, kind: str, ctx) -> tuple[str, str] | None:
    allow_probe = ctx.allow_internal_demo and url.startswith(ctx.demo_origin)
    if not allow_probe:
        allow_probe = check_url_sync(url).allowed
    if not allow_probe:
        return None
    try:
        resp = await client.get(url)
        if resp.status_code != 200:
            return None
        ctype = resp.headers.get("content-type", "").lower()
        if "text/html" in ctype:
            return None
        body = resp.text[:8192]
        low = body.lstrip().lower()
        if low.startswith(("<!doctype", "<html")):
            return None

        if kind == "env":
            keys = ENV_LINE_RE.findall(body)
            sens = [k for k in keys if ENV_SENSITIVE_KEY_RE.search(k)]
            if len(keys) >= 2 and sens:
                return ("env", f"{url}:::{','.join(sens[:4])}")
        elif kind == "git":
            stripped = body.strip()
            if stripped.startswith("ref: refs/heads/") or GIT_SHA_RE.match(stripped):
                return ("git", url)
    except Exception:
        pass
    return None


def _scan_ssr_json_secrets(obj, depth: int = 0) -> list[str]:
    if depth > 10:
        return []
    hits: list[str] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            ks = str(k)
            if isinstance(v, str) and SSR_SECRET_KEY_RE.search(ks):
                if len(v.strip()) >= 12 and not PLACEHOLDER_VAL_RE.search(v.strip()):
                    hits.append(ks)
            else:
                hits.extend(_scan_ssr_json_secrets(v, depth + 1))
    elif isinstance(obj, list):
        for item in obj[:80]:
            hits.extend(_scan_ssr_json_secrets(item, depth + 1))
    return hits


_NEXT_RSC_PUSH_RE = re.compile(r"self\.__next_f\.push\(")
_RSC_KV_SECRET_RE = re.compile(
    r"""["']([A-Za-z0-9_]*(?:secret|private_key|service_role|password_hash|access_token|db_url|database_url|api_secret)[A-Za-z0-9_]*)["']\s*:\s*["']([^"']{12,})["']""",
    re.IGNORECASE,
)


def check_lk05_payload_and_sdk(corpus: list[dict], next_data_json: str, target_url: str) -> CheckFinding:
    """LK-05: Passive detection of dangerouslyAllowBrowser:true, __NEXT_DATA__, and App Router RSC secrets."""
    hits: list[str] = []
    sel = None

    for bundle in corpus:
        txt = bundle["text"]
        if DANGEROUS_BROWSER_RE.search(txt):
            hits.append("AI SDK dangerouslyAllowBrowser: true 활성")
            sel = sel or bundle["url"]
        if "(inline)" in bundle["url"]:
            if re.search(r'"service_role"\s*:\s*"[^"]{16,}"', txt) or re.search(r'"private_key"\s*:\s*"-----BEGIN', txt):
                hits.append("인라인 SSR 페이로드 비밀 키 노출")
                sel = sel or bundle["url"]
            if _NEXT_RSC_PUSH_RE.search(txt):
                unescaped = txt.replace('\\"', '"')
                found_rsc = False
                for label, pat in SERVER_SECRET_PATTERNS:
                    if pat.search(unescaped):
                        hits.append(f"Next.js App Router RSC(self.__next_f) {label} 직렬화")
                        found_rsc = True
                        break
                if not found_rsc:
                    for jm in JWT_RE.finditer(unescaped):
                        if _decode_jwt_role(jm.group(0)) == "service_role":
                            hits.append("Next.js App Router RSC(self.__next_f) service_role JWT 직렬화")
                            found_rsc = True
                            break
                if not found_rsc:
                    for km in _RSC_KV_SECRET_RE.finditer(unescaped):
                        if not PLACEHOLDER_VAL_RE.search(km.group(2).strip()):
                            hits.append(f"Next.js App Router RSC(self.__next_f) 비밀 키 직렬화({km.group(1)})")
                            found_rsc = True
                            break
                if found_rsc:
                    sel = sel or f"{target_url} (self.__next_f)"

    if next_data_json:
        try:
            parsed = json.loads(next_data_json)
            secret_keys = list(dict.fromkeys(_scan_ssr_json_secrets(parsed)))
            if secret_keys:
                hits.append(f"__NEXT_DATA__ 비밀 키 직렬화({', '.join(secret_keys[:3])})")
                sel = sel or f"{target_url} (#__NEXT_DATA__)"
        except Exception:
            pass

    unique_hits = list(dict.fromkeys(hits))
    if unique_hits:
        return CheckFinding(
            code="LK-05",
            passed=False,
            severity="critical",
            title="AI SDK 안전장치 해제·SSR 비밀 혼입",
            detail=" · ".join(unique_hits) + " — 클라이언트에서 확인됨.",
            metric=f"클라이언트 비밀 혼입 {len(unique_hits)}건",
            evidence_selector=sel,
        )

    return CheckFinding(
        code="LK-05",
        passed=True,
        severity="critical",
        title="AI SDK 안전장치 해제·SSR 비밀 혼입",
        detail="dangerouslyAllowBrowser 설정 및 __NEXT_DATA__ SSR 비밀 키 혼입이 발견되지 않았습니다.",
    )


def check_lk06_security_headers(ctx) -> CheckFinding:
    """LK-06: Passive HTTP Observatory-style header, dangerous CORS, and cookie flag check."""
    issues: list[str] = []
    short_metrics: list[str] = []
    sel = None

    for h in getattr(ctx, "same_origin_headers", []):
        if h.get("access-control-allow-origin", "").strip() == "*" and h.get(
            "access-control-allow-credentials", ""
        ).strip().lower() == "true":
            issues.append("위험한 CORS(Origin:* + Credentials:true)")
            short_metrics.append("위험 CORS 조합")
            sel = sel or "Access-Control-Allow-Origin"
            break

    doc_h = getattr(ctx, "doc_headers", {})
    if doc_h:
        missing: list[str] = []
        if doc_h.get("x-content-type-options", "").lower() != "nosniff":
            missing.append("X-Content-Type-Options")
        csp = doc_h.get("content-security-policy", "").lower()
        if not doc_h.get("x-frame-options") and "frame-ancestors" not in csp:
            missing.append("클릭재킹 방어(X-Frame-Options/CSP)")
        if ctx.target_url.lower().startswith("https://") and not doc_h.get("strict-transport-security"):
            missing.append("HSTS")
        if len(missing) >= 2:
            issues.append(f"보안 헤더 누락({', '.join(missing)})")
            short_metrics.append(f"보안 헤더 {len(missing)}종 누락")
            sel = sel or "HTTP Response Headers"

    is_https = ctx.target_url.lower().startswith("https://")
    for raw_cookie in getattr(ctx, "set_cookie_headers", []):
        if not AUTH_COOKIE_NAME_RE.search(raw_cookie.strip()):
            continue
        low = raw_cookie.lower()
        c_missing = []
        if "httponly" not in low:
            c_missing.append("HttpOnly")
        if is_https and "secure" not in low:
            c_missing.append("Secure")
        if c_missing:
            cname = raw_cookie.split("=", 1)[0].strip()
            issues.append(f"인증 쿠키({cname}) {'/'.join(c_missing)} 플래그 누락")
            short_metrics.append("인증 쿠키 플래그 누락")
            sel = sel or f"Set-Cookie: {cname}"
            break

    if issues:
        return CheckFinding(
            code="LK-06",
            passed=False,
            severity="warning",
            title="보안 헤더·CORS·쿠키 플래그",
            detail=" · ".join(issues) + " 확인됨.",
            metric=short_metrics[0] + (f" 외 {len(short_metrics) - 1}건" if len(short_metrics) > 1 else ""),
            evidence_selector=sel,
        )

    return CheckFinding(
        code="LK-06",
        passed=True,
        severity="warning",
        title="보안 헤더·CORS·쿠키 플래그",
        detail="위험한 CORS 조합, 다중 보안 헤더 누락 및 취약한 인증 쿠키 플래그가 없습니다.",
    )


LK02_BUDGETS = {
    "정적·랜딩 앱": (int(2.0 * 1024 * 1024), 500 * 1024, 350 * 1024),
    "데이터·폼 앱": (4 * 1024 * 1024, 1024 * 1024, 600 * 1024),
    "인증·백엔드 앱": (int(6.5 * 1024 * 1024), int(1.2 * 1024 * 1024), 900 * 1024),
}


async def run_leak_checks(
    page: Page, ctx, site_profile: str = "데이터·폼 앱"
) -> tuple[list[CheckFinding], int, float]:
    """Run LK-01..06 and return findings plus (extra_api_calls, wasted_bandwidth_gb)."""
    findings: list[CheckFinding] = []

    # LK-01: Repeated API calls within first 5.0s (excluding blocked writes, analytics, and backoff retries)
    valid_reqs = [
        r for r in ctx.api_requests
        if r["url"] not in ctx.blocked_write_urls
        and not any(dom in r["url"].lower() for dom in ANALYTICS_DOMAINS)
    ]
    failed_urls = {r["url"] for r in ctx.responses if r["status"] >= 400}

    first_ts = valid_reqs[0]["ts"] if valid_reqs else 0.0
    grouped_ts: dict[str, list[float]] = {}
    grouped_urls: dict[str, str] = {}
    for req in valid_reqs:
        if req["ts"] - first_ts <= 5.0:
            key = f"{req['method']} {req['normalized_endpoint']}"
            grouped_ts.setdefault(key, []).append(req["ts"])
            grouped_urls[key] = req["url"]

    repeated: dict[str, int] = {}
    for key, ts_list in grouped_ts.items():
        if len(ts_list) < 3:
            continue
        if grouped_urls[key] in failed_urls:
            gaps = [ts_list[i + 1] - ts_list[i] for i in range(len(ts_list) - 1)]
            if all(g >= 0.85 for g in gaps):
                continue
        repeated[key] = len(ts_list)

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
                metric=f"{worst_cnt}회 반복 · 1천명당 +{extra_api_calls_1k:,}회",
                evidence_selector=worst_ep,
            )
        )
    elif not valid_reqs:
        findings.append(
            CheckFinding(
                code="LK-01",
                passed=True,
                status="na",
                severity="warning",
                title="API 중복 호출 누수",
                detail="초기 로드 시 관찰된 API 요청이 없어 중복 호출 검사 대상이 아닙니다.",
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

    # LK-02: Site-profile fair budgets (total initial transfer, single image, single JS code-splitting)
    total_limit, image_limit, js_limit = LK02_BUDGETS.get(
        site_profile, (4 * 1024 * 1024, 1024 * 1024, 600 * 1024)
    )
    bloated_imgs = [
        r for r in ctx.responses
        if r["resource_type"] == "image" and r["size_bytes"] > image_limit
    ]
    bloated_js = [
        r for r in ctx.responses
        if r["resource_type"] == "script" and r["size_bytes"] > js_limit
    ]
    total_bytes = ctx.total_bytes
    wasted_bytes = 0
    if bloated_imgs:
        wasted_bytes += sum(max(0, r["size_bytes"] - 300 * 1024) for r in bloated_imgs)
    if total_bytes > total_limit:
        wasted_bytes = max(wasted_bytes, total_bytes - total_limit)
    if bloated_js:
        wasted_bytes = max(wasted_bytes, sum(max(0, r["size_bytes"] - js_limit) for r in bloated_js))

    wasted_gb_1k = round((wasted_bytes * 1000) / (1024 ** 3), 2) if wasted_bytes > 0 else 0.0

    if bloated_imgs or total_bytes > total_limit or bloated_js:
        worst_img = max(bloated_imgs, key=lambda r: r["size_bytes"]) if bloated_imgs else None
        worst_js = max(bloated_js, key=lambda r: r["size_bytes"]) if bloated_js else None
        ratios = []
        if worst_img:
            ratios.append(worst_img["size_bytes"] / max(1, image_limit))
        if total_bytes > total_limit:
            ratios.append(total_bytes / max(1, total_limit))
        if worst_js:
            ratios.append(worst_js["size_bytes"] / max(1, js_limit))
        is_severe = max(ratios, default=1.0) > 1.5 or (worst_img and worst_img["size_bytes"] >= 2 * 1024 * 1024)
        tier_tag = "심각" if is_severe else "경미"

        if worst_img:
            mb = round(worst_img["size_bytes"] / (1024 * 1024), 2)
            lim_mb = round(image_limit / (1024 * 1024), 2)
            msg = (
                f"단일 이미지({mb}MB)가 {site_profile} 한도({lim_mb}MB)를 초과했습니다. "
                f"(방문자 1,000명당 약 {wasted_gb_1k}GB 트래픽 낭비)"
            )
            sel = worst_img["url"]
            m_str = f"{mb}MB · {tier_tag} · 1천명당 {wasted_gb_1k}GB"
        elif total_bytes > total_limit:
            mb = round(total_bytes / (1024 * 1024), 2)
            lim_mb = round(total_limit / (1024 * 1024), 1)
            msg = (
                f"초기 총 전송량({mb}MB)이 {site_profile} 한도({lim_mb}MB)를 초과했습니다. "
                f"(방문자 1,000명당 약 {wasted_gb_1k}GB 트래픽 낭비)"
            )
            sel = "document"
            m_str = f"{mb}MB · {tier_tag} · 1천명당 {wasted_gb_1k}GB"
        else:
            kb = round(worst_js["size_bytes"] / 1024)
            lim_kb = round(js_limit / 1024)
            msg = (
                f"단일 JS 번들({kb}KB)이 코드 스플리팅 한도({lim_kb}KB)를 초과했습니다. "
                f"(라우트/지연 로딩 분리 권장)"
            )
            sel = worst_js["url"]
            m_str = f"JS {kb}KB · {tier_tag}"
        findings.append(
            CheckFinding(
                code="LK-02",
                passed=False,
                severity="warning",
                title="비만 에셋·번들 효율",
                detail=msg,
                metric=m_str,
                evidence_selector=sel,
            )
        )
    else:
        findings.append(
            CheckFinding(
                code="LK-02",
                passed=True,
                severity="warning",
                title="비만 에셋·번들 효율",
                detail=f"{site_profile} 기준 이미지·초기 전송량·JS 번들 분할 효율이 모두 적정 범위입니다.",
            )
        )

    # LK-03 + LK-04 concurrent HTTP probes
    corpus = list(ctx.js_bundles) + [
        {"url": f"{ctx.target_url} (inline)", "text": s}
        for s in getattr(ctx, "inline_scripts", [])
    ]
    full_page_js = "\n".join(b["text"] for b in corpus)
    has_gemini_ctx = bool(GEMINI_CONTEXT_RE.search(full_page_js))

    critical_leaks: list[str] = []
    warning_leaks: list[str] = []
    leak_sel = None
    map_candidates: list[str] = []

    for bundle in corpus:
        text = bundle["text"]
        for label, pat in SERVER_SECRET_PATTERNS:
            m = pat.search(text)
            if m:
                critical_leaks.append(f"{label}({_mask_secret(m.group(0))})")
                leak_sel = leak_sel or bundle["url"]

        for jm in JWT_RE.finditer(text):
            tok = jm.group(0)
            if _decode_jwt_role(tok) == "service_role":
                critical_leaks.append(f"Supabase JWT service_role({_mask_secret(tok)})")
                leak_sel = leak_sel or bundle["url"]
                break

        am = AIZA_RE.search(text)
        if am:
            masked = _mask_secret(am.group(0))
            if has_gemini_ctx:
                critical_leaks.append(f"Gemini Google API 키({masked})")
            else:
                warning_leaks.append(
                    f"공개 Google/Firebase AIza 키({masked}) — GCP 콘솔에서 API 제한 및 Gemini 비활성화 확인 권장"
                )
            leak_sel = leak_sel or bundle["url"]

        if "(inline)" not in bundle["url"]:
            sm = SOURCEMAP_RE.search(text)
            if sm:
                map_candidates.append(urljoin(bundle["url"], sm.group(1)))
            elif bundle["url"].endswith(".js"):
                map_candidates.append(bundle["url"] + ".map")

    for log_line in getattr(ctx, "console_logs", []):
        for label, pat in SERVER_SECRET_PATTERNS:
            cm = pat.search(log_line)
            if cm:
                critical_leaks.append(f"console.log에 {label}({_mask_secret(cm.group(0))}) 출력됨")
                leak_sel = leak_sel or "console.log"
                break
        cm_aiza = AIZA_RE.search(log_line)
        if cm_aiza:
            critical_leaks.append(f"console.log에 Google AIza({_mask_secret(cm_aiza.group(0))}) 출력됨")
            leak_sel = leak_sel or "console.log"
        for jm in JWT_RE.finditer(log_line):
            tok = jm.group(0)
            if _decode_jwt_role(tok) == "service_role":
                critical_leaks.append(f"console.log에 service_role JWT({_mask_secret(tok)}) 출력됨")
                leak_sel = leak_sel or "console.log"
                break

    p_target = urlparse(ctx.target_url)
    origin_root = f"{p_target.scheme}://{p_target.netloc}"
    env_url = f"{origin_root}/.env"
    git_url = f"{origin_root}/.git/HEAD"

    unique_maps = list(dict.fromkeys(map_candidates))[:6]
    async with httpx.AsyncClient(timeout=1.6, follow_redirects=False, trust_env=False) as client:
        tasks = [_probe_sourcemap(client, u, ctx) for u in unique_maps]
        tasks.append(_probe_sensitive_file(client, env_url, "env", ctx))
        tasks.append(_probe_sensitive_file(client, git_url, "git", ctx))
        probe_results = await asyncio.gather(*tasks, return_exceptions=True)

    sensitive_hits: list[str] = []
    sensitive_sel = None
    for res in probe_results:
        if not isinstance(res, tuple):
            continue
        kind, val = res
        if kind == "map_secret":
            critical_leaks.append("소스맵(.js.map) 내부 시크릿 키 노출")
            leak_sel = leak_sel or val
        elif kind == "map_plain":
            warning_leaks.append("소스맵(.js.map) 200 OK 단순 공개 노출(시크릿 미검출)")
            leak_sel = leak_sel or val
        elif kind == "env":
            u_part, keys_part = val.split(":::", 1)
            sensitive_hits.append(f"/.env 공개 노출(키: {keys_part})")
            sensitive_sel = sensitive_sel or u_part
        elif kind == "git":
            sensitive_hits.append("/.git/HEAD 공개 노출")
            sensitive_sel = sensitive_sel or val

    all_leaks = list(dict.fromkeys(critical_leaks + warning_leaks))
    if all_leaks:
        sev = "critical" if critical_leaks else "warning"
        findings.append(
            CheckFinding(
                code="LK-03",
                passed=False,
                severity=sev,
                title="시크릿·소스맵 노출",
                detail=" · ".join(all_leaks) + " 적발되었습니다.",
                metric=f"{len(all_leaks)}건 노출",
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
                detail="클라이언트 JS 번들에서 노출된 시크릿 키나 유효한 .js.map 소스맵이 발견되지 않았습니다.",
            )
        )

    # LK-04: Exposed /.env or /.git/HEAD
    if sensitive_hits:
        findings.append(
            CheckFinding(
                code="LK-04",
                passed=False,
                severity="critical",
                title="민감 설정·저장소 파일 노출",
                detail=" · ".join(sensitive_hits) + " — 즉시 차단 필요.",
                metric="민감 파일 공개 노출",
                evidence_selector=sensitive_sel,
            )
        )
    else:
        findings.append(
            CheckFinding(
                code="LK-04",
                passed=True,
                severity="critical",
                title="민감 설정·저장소 파일 노출",
                detail="/.env 및 /.git/HEAD 경로에 대한 공개 노출이 없습니다.",
            )
        )

    # LK-05 & LK-06 (pure passive)
    findings.append(check_lk05_payload_and_sdk(corpus, getattr(ctx, "next_data_json", ""), ctx.target_url))
    findings.append(check_lk06_security_headers(ctx))

    return findings, extra_api_calls_1k, wasted_gb_1k


_SCRIPT_SRC_RE = re.compile(r'<script\b[^>]*\bsrc=["\']([^"\']+)["\']', re.IGNORECASE)


def _is_spa_fallback_html(root_html: str, candidate_html: str, root_len: int, cand_bytes: int) -> bool:
    if not root_html:
        return abs(cand_bytes - root_len) <= 250 and root_len > 0
    root_scripts = set(_SCRIPT_SRC_RE.findall(root_html))
    cand_scripts = set(_SCRIPT_SRC_RE.findall(candidate_html))
    has_shell = any(tok in candidate_html for tok in ('id="root"', "id='root'", 'id="__next"', "id='__next'", 'id="app"'))
    if root_scripts and cand_scripts == root_scripts and has_shell:
        return True
    return abs(cand_bytes - root_len) <= 250 and root_len > 0


async def check_lk09_hidden_admin(ctx) -> CheckFinding:
    """LK-09: Detect exposed unauthenticated /admin route or client-side admin role mutation."""
    corpus = list(getattr(ctx, "js_bundles", [])) + [
        {"url": f"{ctx.target_url} (inline)", "text": s}
        for s in getattr(ctx, "inline_scripts", [])
    ]
    admin_paths: list[str] = []
    client_tamper: Optional[str] = None
    for b in corpus:
        txt = b["text"]
        for m in ADMIN_PATH_RE.finditer(txt):
            path = m.group(1)
            if path not in admin_paths:
                admin_paths.append(path)
        if not client_tamper and ADMIN_MUTATION_RE.search(txt):
            client_tamper = b["url"]

    if client_tamper:
        return CheckFinding(
            code="LK-09",
            passed=False,
            severity="critical",
            title="숨김 어드민·권한 변조 위험",
            detail="클라이언트 번들에 직접적인 관리자 권한(is_admin/role) 변경 코드가 포함돼 있습니다.",
            metric="클라이언트 권한 변경",
            evidence_selector=client_tamper,
        )

    if not admin_paths or getattr(ctx, "allow_internal_demo", False):
        if not admin_paths:
            return CheckFinding(
                code="LK-09",
                passed=True,
                status="na",
                severity="critical",
                title="숨김 어드민·권한 변조 위험",
                detail="클라이언트 번들에서 노출된 관리자 라우트나 권한 변경 패턴이 발견되지 않았습니다.",
            )

    p = urlparse(ctx.target_url)
    origin = f"{p.scheme}://{p.netloc}"
    root_html = getattr(ctx, "root_html", "")
    root_len = 0
    for r in getattr(ctx, "responses", []):
        if r.get("resource_type") == "document":
            root_len = r.get("size_bytes", 0)
            break

    allow_priv = getattr(getattr(ctx, "policy", None), "allow_private_ip", False)
    async with httpx.AsyncClient(timeout=2.0, follow_redirects=False, trust_env=False) as client:
        for path in admin_paths[:2]:
            if not allow_priv:
                ok, _ = await asyncio.to_thread(resolve_and_check_host, (p.hostname or "").lower())
                if not ok:
                    break
            try:
                resp = await client.get(f"{origin}{path}")
                if 300 <= resp.status_code < 400:
                    loc = (resp.headers.get("location") or "").lower()
                    if any(tok in loc for tok in ("/login", "/signin", "/auth")) or loc.rstrip("/") in ("", origin.lower()):
                        continue
                ctype = resp.headers.get("content-type", "").lower()
                if resp.status_code == 200 and "html" in ctype:
                    low_body = resp.text.lower()
                    if _is_spa_fallback_html(root_html, resp.text, root_len, len(resp.content)):
                        continue
                    is_login_gate = 'type="password"' in low_body or "type='password'" in low_body
                    looks_admin = any(tok in low_body for tok in ("admin", "관리자", "users", "dashboard"))
                    if looks_admin and not is_login_gate:
                        return CheckFinding(
                            code="LK-09",
                            passed=False,
                            severity="critical",
                            title="숨김 어드민·권한 변조 위험",
                            detail=f"비인증 상태에서 관리자 경로({path})가 200 OK 관리 화면으로 직접 열립니다.",
                            metric=f"{path} 노출",
                            evidence_selector=path,
                        )
            except Exception:
                continue

    return CheckFinding(
        code="LK-09",
        passed=True,
        severity="critical",
        title="숨김 어드민·권한 변조 위험",
        detail="관리자 경로가 비인증 상태에서 직접 노출되지 않습니다.",
    )


def check_lk10_pg_keys_runtime(ctx) -> CheckFinding:
    """LK-10: Detect exposed PG secret keys or test keys left on production domains."""
    corpus = list(getattr(ctx, "js_bundles", [])) + [
        {"url": f"{ctx.target_url} (inline)", "text": s}
        for s in getattr(ctx, "inline_scripts", [])
    ]
    secrets: list[str] = []
    tests: list[str] = []
    sel = None
    is_local = getattr(ctx, "allow_internal_demo", False)

    for b in corpus:
        txt = b["text"]
        for label, pat in PG_SECRET_PATTERNS:
            m = pat.search(txt)
            if m:
                secrets.append(f"{label}({_mask_secret(m.group(0))})")
                sel = sel or b["url"]
        if not is_local:
            for label, pat in PG_TEST_CLIENT_PATTERNS:
                m = pat.search(txt)
                if m:
                    tests.append(label)
                    sel = sel or b["url"]

    if secrets:
        return CheckFinding(
            code="LK-10",
            passed=False,
            severity="critical",
            title="결제(PG) 시크릿·테스트 키 결함",
            detail="브라우저 번들에 결제 시크릿 키(" + ", ".join(secrets[:2]) + ")가 노출되었습니다.",
            metric="PG 시크릿 노출",
            evidence_selector=sel,
        )
    if tests:
        return CheckFinding(
            code="LK-10",
            passed=False,
            severity="warning",
            title="결제(PG) 시크릿·테스트 키 결함",
            detail="배포 번들에 결제 테스트 키(" + ", ".join(dict.fromkeys(tests)) + ")가 남아 있습니다.",
            metric="테스트 키 방치",
            evidence_selector=sel,
        )
    return CheckFinding(
        code="LK-10",
        passed=True,
        status="na",
        severity="warning",
        title="결제(PG) 시크릿·테스트 키 결함",
        detail="결제(PG) 테스트 키나 시크릿 키 노출이 발견되지 않았습니다.",
    )


_PII_KEY_NAMES = {
    "email", "user_email", "phone", "phone_number", "mobile", "tel",
    "billing_key", "card_number", "ssn", "resident_number",
    "password_hash", "hashed_password", "home_address",
    "stripe_customer_id", "bank_account",
}
_EMAIL_VAL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
_PUBLIC_EMAIL_PREFIXES = (
    "support@", "info@", "contact@", "help@", "noreply@", "no-reply@",
    "hello@", "sales@", "press@", "privacy@", "legal@",
)
_BAAS_ORIGIN_RE = re.compile(r"(?:\.supabase\.co/rest/v1/|firestore\.googleapis\.com/|firebaseio\.com/)", re.IGNORECASE)


def _unwrap_firestore_doc(doc: dict) -> dict:
    fields = doc.get("fields")
    if not isinstance(fields, dict):
        return doc
    flat: dict = {}
    for k, v in fields.items():
        if isinstance(v, dict):
            for vk in ("stringValue", "integerValue", "doubleValue", "booleanValue"):
                if vk in v:
                    flat[k] = v[vk]
                    break
        else:
            flat[k] = v
    return flat


def _extract_records(data) -> list[dict]:
    if isinstance(data, list):
        return [r for r in data if isinstance(r, dict)]
    if isinstance(data, dict):
        docs = data.get("documents")
        if isinstance(docs, list):
            return [_unwrap_firestore_doc(d) for d in docs if isinstance(d, dict)]
        for key in ("data", "users", "items", "results", "records", "rows"):
            val = data.get(key)
            if isinstance(val, list):
                return [r for r in val if isinstance(r, dict)]
    return []


def check_lk07_runtime_baas_pii(ctx) -> CheckFinding:
    """LK-07 (Runtime Passive): Detect multi-record PII leaks in unauthenticated BaaS/API JSON."""
    entries = getattr(ctx, "baas_json_bodies", []) or []
    saw_baas = any(_BAAS_ORIGIN_RE.search(e.get("url", "")) for e in entries)

    hits: list[tuple[str, list[str], int]] = []
    for entry in entries:
        raw_text = entry.get("text") or ""
        if not raw_text:
            continue
        try:
            parsed = json.loads(raw_text)
        except Exception:
            continue
        records = _extract_records(parsed)
        if len(records) < 2:
            continue

        distinct_by_key: dict[str, set[str]] = {}
        for rec in records[:50]:
            for k, v in rec.items():
                k_low = str(k).lower()
                if k_low not in _PII_KEY_NAMES or v is None:
                    continue
                sval = str(v).strip()
                if len(sval) < 4:
                    continue
                if "email" in k_low:
                    if not _EMAIL_VAL_RE.match(sval) or sval.lower().startswith(_PUBLIC_EMAIL_PREFIXES):
                        continue
                distinct_by_key.setdefault(k_low, set()).add(sval.lower())

        leaked_keys = sorted(k for k, vals in distinct_by_key.items() if len(vals) >= 2)
        if leaked_keys:
            path = urlparse(entry.get("url", "")).path or entry.get("url", "")
            hits.append((path, leaked_keys, len(records)))

    if hits:
        path, keys, cnt = hits[0]
        return CheckFinding(
            code="LK-07",
            passed=False,
            status="fail",
            severity="critical",
            title="BaaS(Supabase/Firebase) 비인증 데이터 노출",
            detail=f"비로그인 초기 로드 응답에서 타인 개인정보({', '.join(keys[:3])}) 다건 노출 감지 ({path}, {cnt}건)",
            metric=f"타인 PII {cnt}건 노출",
            evidence_selector=path,
        )

    if saw_baas:
        return CheckFinding(
            code="LK-07",
            passed=True,
            status="pass",
            severity="critical",
            title="BaaS(Supabase/Firebase) 비인증 데이터 노출",
            detail="비로그인 BaaS 응답에서 타인 개인정보 다건 노출이 감지되지 않았습니다.",
        )

    return CheckFinding(
        code="LK-07",
        passed=True,
        status="na",
        severity="critical",
        title="BaaS(Supabase/Firebase) 비인증 데이터 노출",
        detail="비로그인 초기 로드에서 BaaS/회원 JSON 응답이 감지되지 않았습니다.",
    )
