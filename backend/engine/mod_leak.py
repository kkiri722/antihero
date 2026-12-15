import asyncio
import base64
import json
import re
from urllib.parse import urljoin, urlparse

import httpx
from playwright.async_api import Page

from backend.guards.domain_guard import check_url_sync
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
    allow_probe = ctx.allow_internal_demo and map_url.startswith(ctx.demo_origin)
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
            return ("map", map_url)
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


def check_lk05_payload_and_sdk(corpus: list[dict], next_data_json: str, target_url: str) -> CheckFinding:
    """LK-05: Passive detection of dangerouslyAllowBrowser:true and secrets serialized in SSR payloads."""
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


async def run_leak_checks(page: Page, ctx) -> tuple[list[CheckFinding], int, float]:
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

    # LK-02: Oversized single image (>1.0MB) or initial transfer (>5.0MB) via CDP wire bytes
    image_limit = 1024 * 1024
    total_limit = 5 * 1024 * 1024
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
                f"단일 이미지({mb}MB)가 1.0MB 한도를 초과했습니다. "
                f"(방문자 1,000명당 약 {wasted_gb_1k}GB 트래픽 낭비)"
            )
            sel = worst_img["url"]
        else:
            mb = round(total_bytes / (1024 * 1024), 2)
            msg = (
                f"초기 총 전송량({mb}MB)이 5.0MB 상한을 초과했습니다. "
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
                metric=f"{mb}MB · 1천명당 {wasted_gb_1k}GB",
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
                detail="1.0MB 초과 이미지 및 5.0MB 초과 초기 전송량이 없습니다.",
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
        if kind == "map":
            critical_leaks.append("소스맵(.js.map) 200 OK 공개 노출")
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
