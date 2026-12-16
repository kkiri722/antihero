import re
from typing import NamedTuple, Optional


class CVEEntry(NamedTuple):
    ecosystem: str  # "npm" | "pypi"
    package: str
    cve_id: str
    min_ver: tuple[int, int, int]  # inclusive
    fixed_ver: tuple[int, int, int]  # exclusive upper bound
    severity: str  # "critical" | "warning"
    summary: str


# Curated 50 high-impact web/vibe-coding CVEs (0-token local lookup)
CURATED_CVES: tuple[CVEEntry, ...] = (
    # Next.js
    CVEEntry("npm", "next", "CVE-2025-29927", (11, 1, 4), (14, 2, 25), "critical", "Middleware 인증 우회 취약점"),
    CVEEntry("npm", "next", "CVE-2025-29927", (15, 0, 0), (15, 2, 3), "critical", "Middleware 인증 우회 취약점"),
    CVEEntry("npm", "next", "CVE-2024-34351", (13, 4, 0), (14, 1, 1), "warning", "Server Actions SSRF 취약점"),
    CVEEntry("npm", "next", "CVE-2024-46982", (13, 5, 1), (14, 2, 10), "warning", "캐시 포이즈닝 취약점"),
    CVEEntry("npm", "next", "CVE-2024-51479", (14, 0, 0), (14, 2, 15), "warning", "인증 인가 우회 주의"),
    # Vite & Esbuild
    CVEEntry("npm", "vite", "CVE-2025-30208", (0, 0, 0), (4, 5, 10), "critical", "@fs 임의 파일 읽기 취약점"),
    CVEEntry("npm", "vite", "CVE-2025-30208", (5, 0, 0), (5, 4, 15), "critical", "@fs 임의 파일 읽기 취약점"),
    CVEEntry("npm", "vite", "CVE-2025-30208", (6, 0, 0), (6, 2, 3), "critical", "@fs 임의 파일 읽기 취약점"),
    CVEEntry("npm", "esbuild", "GHSA-67mh-4wv8-2f99", (0, 0, 0), (0, 25, 0), "warning", "개발 서버 CORS 정보 유출"),
    # HTTP / Auth / Core npm
    CVEEntry("npm", "axios", "CVE-2024-39338", (1, 3, 2), (1, 7, 4), "warning", "SSRF 크리덴셜 유출"),
    CVEEntry("npm", "axios", "CVE-2025-27152", (1, 0, 0), (1, 8, 2), "warning", "절대 URL SSRF·키 유출"),
    CVEEntry("npm", "express", "CVE-2024-29041", (0, 0, 0), (4, 19, 2), "warning", "Open Redirect 취약점"),
    CVEEntry("npm", "express", "CVE-2024-43796", (0, 0, 0), (4, 20, 0), "warning", "res.redirect XSS 취약점"),
    CVEEntry("npm", "path-to-regexp", "CVE-2024-45296", (0, 0, 0), (0, 1, 10), "warning", "정규식 DoS(ReDoS)"),
    CVEEntry("npm", "path-to-regexp", "CVE-2024-45296", (1, 0, 0), (6, 3, 0), "warning", "정규식 DoS(ReDoS)"),
    CVEEntry("npm", "jsonwebtoken", "CVE-2022-23529", (0, 0, 0), (9, 0, 0), "critical", "악성 키 기반 RCE 취약점"),
    CVEEntry("npm", "next-auth", "CVE-2024-39902", (4, 0, 0), (4, 24, 7), "warning", "OAuth 리다이렉트 검증 우회"),
    CVEEntry("npm", "dompurify", "CVE-2024-45801", (0, 0, 0), (3, 1, 3), "warning", "Prototype Pollution XSS 우회"),
    CVEEntry("npm", "dompurify", "CVE-2025-26791", (3, 1, 3), (3, 2, 4), "warning", "mXSS 우회 취약점"),
    CVEEntry("npm", "lodash", "CVE-2021-23337", (0, 0, 0), (4, 17, 21), "warning", "Command Injection·Prototype Pollution"),
    CVEEntry("npm", "tar", "CVE-2024-28863", (0, 0, 0), (6, 2, 1), "warning", "압축 해제 DoS 취약점"),
    CVEEntry("npm", "ws", "CVE-2024-37890", (7, 0, 0), (7, 5, 10), "warning", "WebSocket DoS 크래시"),
    CVEEntry("npm", "ws", "CVE-2024-37890", (8, 0, 0), (8, 17, 1), "warning", "WebSocket DoS 크래시"),
    CVEEntry("npm", "undici", "CVE-2024-30260", (0, 0, 0), (6, 11, 1), "warning", "Cross-origin 쿠키·인증 헤더 유출"),
    CVEEntry("npm", "semver", "CVE-2022-25883", (0, 0, 0), (7, 5, 2), "warning", "정규식 ReDoS 취약점"),
    CVEEntry("npm", "braces", "CVE-2024-4068", (0, 0, 0), (3, 0, 3), "warning", "메모리 고갈 DoS"),
    CVEEntry("npm", "micromatch", "CVE-2024-4067", (0, 0, 0), (4, 0, 8), "warning", "정규식 ReDoS 취약점"),
    CVEEntry("npm", "marked", "CVE-2022-21680", (0, 0, 0), (4, 0, 10), "warning", "마크다운 ReDoS·XSS"),
    CVEEntry("npm", "prismjs", "CVE-2024-53382", (0, 0, 0), (1, 30, 0), "warning", "DOM Clobbering XSS"),
    CVEEntry("npm", "serialize-javascript", "CVE-2020-7660", (0, 0, 0), (6, 0, 2), "warning", "XSS·임의 코드 주입"),
    CVEEntry("npm", "follow-redirects", "CVE-2024-28849", (0, 0, 0), (1, 15, 6), "warning", "리다이렉트 시 Authorization 유출"),
    CVEEntry("npm", "cookie", "CVE-2024-47764", (0, 0, 0), (0, 7, 0), "warning", "쿠키 파싱 오염 취약점"),
    CVEEntry("npm", "serve-static", "CVE-2024-43799", (0, 0, 0), (1, 16, 0), "warning", "Open Redirect·XSS"),
    CVEEntry("npm", "send", "CVE-2024-43799", (0, 0, 0), (0, 19, 0), "warning", "Open Redirect·XSS"),
    CVEEntry("npm", "body-parser", "CVE-2024-45590", (0, 0, 0), (1, 20, 3), "warning", "URL 인코딩 파서 DoS"),
    CVEEntry("npm", "multer", "CVE-2022-24434", (0, 0, 0), (1, 4, 5), "warning", "파일 업로드 DoS 취약점"),
    CVEEntry("npm", "vm2", "CVE-2023-37903", (0, 0, 0), (99, 0, 0), "critical", "샌드박스 탈출 RCE(폐기 패키지)"),
    CVEEntry("npm", "node-fetch", "CVE-2022-0235", (0, 0, 0), (2, 6, 7), "warning", "Cross-origin 민감 헤더 유출"),
    CVEEntry("npm", "cross-spawn", "CVE-2024-21538", (0, 0, 0), (7, 0, 5), "warning", "정규식 ReDoS 취약점"),
    # PyPI
    CVEEntry("pypi", "starlette", "CVE-2024-47874", (0, 0, 0), (0, 40, 0), "warning", "Multipart DoS 취약점"),
    CVEEntry("pypi", "python-multipart", "CVE-2024-53981", (0, 0, 0), (0, 0, 18), "warning", "DoS 메모리 과소비"),
    CVEEntry("pypi", "fastapi", "CVE-2024-24762", (0, 0, 0), (0, 109, 1), "warning", "Multipart ReDoS 취약점"),
    CVEEntry("pypi", "django", "CVE-2024-45230", (4, 2, 0), (4, 2, 16), "warning", "urlize ReDoS 취약점"),
    CVEEntry("pypi", "django", "CVE-2024-45230", (5, 0, 0), (5, 0, 9), "warning", "urlize ReDoS 취약점"),
    CVEEntry("pypi", "werkzeug", "CVE-2024-34069", (0, 0, 0), (3, 0, 3), "critical", "디버거 원격 코드 실행(RCE)"),
    CVEEntry("pypi", "jinja2", "CVE-2024-56326", (0, 0, 0), (3, 1, 5), "warning", "템플릿 샌드박스 우회"),
    CVEEntry("pypi", "pyjwt", "CVE-2024-53861", (0, 0, 0), (2, 10, 1), "warning", "iss 클레임 검증 우회"),
    CVEEntry("pypi", "requests", "CVE-2024-35195", (0, 0, 0), (2, 32, 0), "warning", "TLS 인증서 검증 우회"),
    CVEEntry("pypi", "urllib3", "CVE-2024-37891", (0, 0, 0), (2, 2, 2), "warning", "Proxy-Authorization 헤더 유출"),
    CVEEntry("pypi", "cryptography", "CVE-2024-26130", (0, 0, 0), (42, 0, 4), "warning", "NULL 포인터 역참조 크래시"),
    CVEEntry("pypi", "pillow", "CVE-2024-28219", (0, 0, 0), (10, 3, 0), "warning", "버퍼 오버플로 취약점"),
    CVEEntry("pypi", "aiohttp", "CVE-2024-23334", (0, 0, 0), (3, 9, 2), "critical", "정적 파일 Path Traversal"),
    CVEEntry("pypi", "pyyaml", "CVE-2020-14343", (0, 0, 0), (5, 4, 0), "critical", "임의 코드 실행(FullLoader)"),
    CVEEntry("pypi", "langchain-core", "CVE-2024-36480", (0, 0, 0), (0, 2, 43), "warning", "직렬화·인젝션 취약점"),
)

TYPOSQUAT_PACKAGES: dict[str, dict[str, str]] = {
    "npm": {
        "crossenv": "cross-env",
        "event-stream": "악성 백도어 이력",
        "flatmap-stream": "악성 패키지",
        "lodashs": "lodash",
        "reac": "react",
        "reacts": "react",
        "nextjs-auth": "next-auth",
        "supabase-client-js": "@supabase/supabase-js",
        "expresss": "express",
        "axois": "axios",
        "tailwincss": "tailwindcss",
    },
    "pypi": {
        "reqeusts": "requests",
        "requets": "requests",
        "urllib": "urllib3",
        "colourama": "colorama",
        "beautifulsoup": "beautifulsoup4",
        "python3-dateutil": "python-dateutil",
        "jeIlyfish": "jellyfish",
        "py-jwt": "pyjwt",
        "fast-api": "fastapi",
        "openai-api": "openai",
    },
}

_SEMVER_RE = re.compile(r"(\d+)\.(\d+)(?:\.(\d+))?")
_SKIP_SPEC_TOKENS = ("*", "latest", "next", "canary", "workspace:", "git+", "file:", "link:")


def parse_semver_range(
    spec: str,
) -> Optional[tuple[tuple[int, int, int], Optional[tuple[int, int, int]]]]:
    """Parse npm/PyPI spec into (lower_ver, exclusive_upper_bound_or_None_if_exact)."""
    raw = (spec or "").strip()
    if not raw:
        return None
    low = raw.lower()
    if any(tok in low for tok in _SKIP_SPEC_TOKENS):
        return None
    first_clause = raw.split(",")[0].strip()
    if first_clause.startswith(">") and "<" not in raw:
        return None
    m = _SEMVER_RE.search(first_clause)
    if not m:
        return None
    maj, min_v, pat = int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)
    ver = (maj, min_v, pat)

    prefix = first_clause[: m.start()].strip()
    if "^" in prefix:
        if maj > 0:
            return ver, (maj + 1, 0, 0)
        if min_v > 0:
            return ver, (0, min_v + 1, 0)
        return ver, (0, 0, pat + 1)
    if "~" in prefix:
        return ver, (maj, min_v + 1, 0)
    # Open range like ">=14.0.0 <14.2.25" or exact pin ("14.2.20", "==14.2.20")
    if "<" in raw and "," in raw:
        right = raw.split(",", 1)[1].strip()
        rm = _SEMVER_RE.search(right)
        if rm:
            rver = (int(rm.group(1)), int(rm.group(2)), int(rm.group(3) or 0))
            return ver, rver
    return ver, None


def parse_semver(spec: str) -> Optional[tuple[int, int, int]]:
    parsed = parse_semver_range(spec)
    return parsed[0] if parsed else None


def _fmt_ver(v: tuple[int, int, int]) -> str:
    return f"{v[0]}.{v[1]}.{v[2]}"


def match_dependencies_detailed(
    npm_deps: dict[str, str],
    py_deps: dict[str, str],
    locked_npm: Optional[dict[str, str]] = None,
) -> tuple[list[dict], list[dict], list[dict]]:
    """Match dependencies into (confirmed_critical, confirmed_warning, unverified_range_hits)."""
    critical_hits: list[dict] = []
    warning_hits: list[dict] = []
    unverified_hits: list[dict] = []
    seen_keys: set[tuple[str, str, str]] = set()
    locked_map = {k.strip().lower(): v for k, v in (locked_npm or {}).items()}

    for eco, deps in (("npm", npm_deps), ("pypi", py_deps)):
        typos = TYPOSQUAT_PACKAGES.get(eco, {})
        for raw_name, raw_spec in deps.items():
            pkg = raw_name.strip().lower()
            if raw_name.strip() in typos or pkg in typos:
                target = typos.get(raw_name.strip()) or typos.get(pkg) or ""
                hit = {
                    "package": raw_name.strip(),
                    "version": raw_spec.strip() or "*",
                    "cve_id": "TYPOSQUAT",
                    "summary": f"오타 악성 패키지 의심(정상 패키지: {target})",
                    "fixed_ver": target,
                }
                critical_hits.append(hit)
                continue

            if eco == "npm" and pkg in locked_map:
                parsed = parse_semver_range(locked_map[pkg])
            else:
                parsed = parse_semver_range(raw_spec)
            if parsed is None:
                continue
            ver, range_upper = parsed

            for entry in CURATED_CVES:
                if entry.ecosystem != eco or entry.package != pkg:
                    continue
                if entry.min_ver <= ver < entry.fixed_ver:
                    key = (eco, pkg, entry.cve_id)
                    if key in seen_keys:
                        continue
                    seen_keys.add(key)
                    confirmed = range_upper is None or range_upper <= entry.fixed_ver
                    hit = {
                        "package": raw_name.strip(),
                        "version": locked_map[pkg] if (eco == "npm" and pkg in locked_map) else _fmt_ver(ver),
                        "cve_id": entry.cve_id,
                        "summary": entry.summary,
                        "fixed_ver": f">={_fmt_ver(entry.fixed_ver)}",
                    }
                    if not confirmed:
                        unverified_hits.append(hit)
                    elif entry.severity == "critical":
                        critical_hits.append(hit)
                    else:
                        warning_hits.append(hit)

    return critical_hits, warning_hits, unverified_hits


def match_dependencies(
    npm_deps: dict[str, str],
    py_deps: dict[str, str],
    locked_npm: Optional[dict[str, str]] = None,
) -> tuple[list[dict], list[dict]]:
    """Backward-compatible dependency matcher returning (confirmed_critical, confirmed_warning)."""
    crit, warn, _ = match_dependencies_detailed(npm_deps, py_deps, locked_npm=locked_npm)
    return crit, warn
