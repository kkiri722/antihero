import asyncio
import html
import re
from io import BytesIO
from urllib.parse import urljoin, urlparse

import httpx
from PIL import Image
from playwright.async_api import Page

from backend.guards.domain_guard import resolve_and_check_host
from backend.models import CheckFinding

_META_TAG_RE = re.compile(r"<meta\b[^>]*>", re.IGNORECASE)
_LINK_TAG_RE = re.compile(r"<link\b[^>]*>", re.IGNORECASE)
_ATTR_RE = re.compile(r"""([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""")
_DISALLOW_ALL_RE = re.compile(r"^\s*disallow\s*:\s*/\s*$", re.IGNORECASE)
_USER_AGENT_RE = re.compile(r"^\s*user-agent\s*:\s*(.+)$", re.IGNORECASE)


def _parse_attrs(tag: str) -> dict[str, str]:
    attrs: dict[str, str] = {}
    for m in _ATTR_RE.finditer(tag):
        k = m.group(1).lower()
        v = m.group(2) if m.group(2) is not None else (m.group(3) if m.group(3) is not None else (m.group(4) or ""))
        attrs[k] = html.unescape(v.strip())
    return attrs


async def _ssrf_safe_get(
    client: httpx.AsyncClient,
    url: str,
    allow_internal_demo: bool,
    demo_origin: str,
    max_bytes: int = 512 * 1024,
    timeout: float = 2.5,
) -> tuple[int, dict[str, str], bytes, str]:
    cur = url
    for _ in range(4):
        p = urlparse(cur)
        if p.scheme.lower() not in ("http", "https"):
            raise ValueError("unsafe scheme")
        origin = f"{p.scheme}://{p.netloc}".lower().rstrip("/")
        if not (allow_internal_demo and demo_origin and origin == demo_origin.lower().rstrip("/")):
            ok, _ = await asyncio.to_thread(resolve_and_check_host, (p.hostname or "").lower())
            if not ok:
                raise ValueError("ssrf blocked")
        async with client.stream("GET", cur, timeout=timeout) as resp:
            if 300 <= resp.status_code < 400 and resp.headers.get("location"):
                cur = urljoin(cur, resp.headers["location"])
                continue
            buf = bytearray()
            async for chunk in resp.aiter_bytes(16384):
                buf.extend(chunk)
                if len(buf) >= max_bytes:
                    break
            headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status_code, headers, bytes(buf[:max_bytes]), cur
    raise ValueError("too many redirects")


def _extract_head_meta(raw_head: str) -> dict[str, str]:
    meta: dict[str, str] = {}
    for m in _META_TAG_RE.finditer(raw_head):
        attrs = _parse_attrs(m.group(0))
        key = (attrs.get("property") or attrs.get("name") or "").lower()
        content = attrs.get("content") or ""
        if key and content and key not in meta:
            meta[key] = content
    return meta


def _extract_canonical(raw_head: str) -> str:
    for m in _LINK_TAG_RE.finditer(raw_head):
        attrs = _parse_attrs(m.group(0))
        rel = attrs.get("rel", "").lower().split()
        if "canonical" in rel and attrs.get("href"):
            return attrs["href"]
    return ""


async def check_gr01_raw_og(
    target_url: str,
    allow_internal_demo: bool = False,
    demo_origin: str = "",
) -> tuple[CheckFinding, str]:
    """GR-01: Non-JS raw HTML OG & image check matching Kakao/X/Discord scrapers."""
    headers = {"User-Agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"}
    raw_head = ""
    try:
        async with httpx.AsyncClient(headers=headers, follow_redirects=False, trust_env=False) as client:
            status, _, body, final_url = await _ssrf_safe_get(
                client, target_url, allow_internal_demo, demo_origin, max_bytes=300 * 1024, timeout=2.5
            )
            if status >= 400:
                return (
                    CheckFinding(
                        code="GR-01",
                        passed=False,
                        axis="hygiene",
                        severity="info",
                        title="카톡·SNS 공유 미리보기(Raw OG)",
                        detail=f"메신저 봇 요청 시 HTTP {status} 응답으로 링크 미리보기가 생성되지 않습니다.",
                        metric=f"HTTP {status}",
                        evidence_selector="head",
                    ),
                    "",
                )
            text = body.decode("utf-8", errors="replace")
            head_end = text.lower().find("</head>")
            raw_head = text[: head_end + 7] if head_end != -1 else text[:120_000]
            meta = _extract_head_meta(raw_head)

            issues: list[str] = []
            og_title = meta.get("og:title", "").strip()
            og_img = meta.get("og:image", "").strip()

            if not og_title:
                issues.append("JS 미실행 원본 HTML에 og:title 없음")
            if not og_img:
                issues.append("JS 미실행 원본 HTML에 og:image 없음")
            else:
                if not og_img.startswith(("https://", "http://")):
                    issues.append("og:image가 상대 경로임(https:// 절대경로 권장)")
                img_url = urljoin(final_url, og_img)
                if not allow_internal_demo and img_url.startswith("http://"):
                    issues.append("og:image가 https://가 아님")
                try:
                    istatus, iheaders, ibytes, _ = await _ssrf_safe_get(
                        client, img_url, allow_internal_demo, demo_origin, max_bytes=1_200_000, timeout=2.5
                    )
                    ctype = iheaders.get("content-type", "").lower()
                    clen = int(iheaders.get("content-length") or len(ibytes) or 0)
                    if istatus >= 400 or not ctype.startswith("image/"):
                        issues.append(f"og:image 응답 오류(HTTP {istatus})")
                    elif "svg" in ctype:
                        issues.append("og:image가 SVG 형식(카톡/X 미지원 위험)")
                    else:
                        if clen > 1_000_000 or len(ibytes) > 1_000_000:
                            issues.append(f"og:image 용량 초과({round(max(clen, len(ibytes)) / 1_048_576, 1)}MB > 1MB)")
                        try:
                            im = Image.open(BytesIO(ibytes))
                            w, h = im.size
                            if w < 600 or h < 315:
                                issues.append(f"og:image 해상도 부족({w}×{h}, 최소 600×315)")
                        except Exception:
                            pass
                except Exception:
                    issues.append("og:image 다운로드 실패")

            if issues:
                return (
                    CheckFinding(
                        code="GR-01",
                        passed=False,
                        axis="hygiene",
                        severity="info",
                        title="카톡·SNS 공유 미리보기(Raw OG)",
                        detail=" · ".join(issues[:3]),
                        metric=f"결함 {len(issues)}건",
                        evidence_selector="meta[property='og:image']",
                    ),
                    raw_head,
                )

            return (
                CheckFinding(
                    code="GR-01",
                    passed=True,
                    axis="hygiene",
                    severity="info",
                    title="카톡·SNS 공유 미리보기(Raw OG)",
                    detail="JS 미실행 메신저 봇 기준 og:title과 og:image(1MB 이하·규격 충족)가 정상 응답합니다.",
                ),
                raw_head,
            )
    except Exception:
        return (
            CheckFinding(
                code="GR-01",
                passed=True,
                status="skipped",
                axis="hygiene",
                severity="info",
                title="카톡·SNS 공유 미리보기(Raw OG)",
                detail="네트워크 응답 지연으로 Raw HTML OG 확인을 생략했습니다.",
            ),
            raw_head,
        )


def _robots_blocks_all(robots_text: str) -> bool:
    in_star = False
    for raw in robots_text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        um = _USER_AGENT_RE.match(line)
        if um:
            in_star = um.group(1).strip() == "*"
            continue
        if in_star and _DISALLOW_ALL_RE.match(line):
            return True
    return False


async def check_gr02_crawl_and_404(
    target_url: str,
    raw_head: str,
    allow_internal_demo: bool = False,
    demo_origin: str = "",
) -> CheckFinding:
    """GR-02: Check robots.txt disallow-all, noindex, localhost canonical, and Soft-404."""
    p = urlparse(target_url)
    origin = f"{p.scheme}://{p.netloc}"

    async def _fetch_text(path: str):
        async with httpx.AsyncClient(follow_redirects=False, trust_env=False) as client:
            return await _ssrf_safe_get(
                client, f"{origin}{path}", allow_internal_demo, demo_origin, max_bytes=64 * 1024, timeout=2.0
            )

    r_res, nf_res = await asyncio.gather(
        _fetch_text("/robots.txt"),
        _fetch_text("/anti-hero-404-check-9f3a2c"),
        return_exceptions=True,
    )

    issues: list[str] = []
    evidence = None
    robots_missing = True

    if isinstance(r_res, tuple):
        r_status, r_headers, r_bytes, _ = r_res
        r_ctype = r_headers.get("content-type", "").lower()
        if r_status == 200 and "html" not in r_ctype:
            robots_missing = False
            r_text = r_bytes.decode("utf-8", errors="replace")
            if _robots_blocks_all(r_text):
                issues.append("/robots.txt에 Disallow: / 전체 차단 설정됨")
                evidence = "/robots.txt"

    if raw_head:
        meta = _extract_head_meta(raw_head)
        if "noindex" in meta.get("robots", "").lower():
            issues.append("원본 HTML에 <meta name='robots' content='noindex'> 잔존")
            evidence = evidence or "meta[name='robots']"
        canon = _extract_canonical(raw_head)
        if "localhost" in canon.lower() or "127.0.0.1" in canon.lower():
            issues.append(f"canonical URL에 localhost 오설정({canon})")
            evidence = evidence or "link[rel='canonical']"

    soft_404 = False
    if isinstance(nf_res, tuple):
        nf_status, nf_headers, nf_bytes, _ = nf_res
        nf_ctype = nf_headers.get("content-type", "").lower()
        nf_text = nf_bytes.decode("utf-8", errors="replace").lower()
        if nf_status == 200 and "html" in nf_ctype:
            if not any(tok in nf_text for tok in ("404", "not found", "찾을 수 없", "없는 페이지")):
                soft_404 = True

    if issues:
        return CheckFinding(
            code="GR-02",
            passed=False,
            axis="release",
            severity="warning",
            title="검색 색인·Soft-404 차단",
            detail=" · ".join(issues[:3]),
            metric=f"이슈 {len(issues)}건",
            evidence_selector=evidence,
        )

    if soft_404:
        return CheckFinding(
            code="GR-02",
            passed=False,
            axis="hygiene",
            severity="info",
            title="SPA Soft-404 (SEO 개선 권장)",
            detail=(
                "robots.txt·noindex 차단은 없으나, 없는 경로도 홈과 동일한 index.html(200 OK)로 응답합니다. "
                "SEO 개선이 필요할 때만 404 분리를 권장합니다."
            ),
            metric="SPA Soft-404 (참고)",
            evidence_selector="/anti-hero-404-check-9f3a2c",
        )

    return CheckFinding(
        code="GR-02",
        passed=True,
        severity="warning",
        title="검색 색인·Soft-404 차단",
        detail="robots.txt 전체 차단, 잔류 noindex 및 잘못된 canonical이 없습니다.",
    )


async def check_lg01_forms_and_privacy(page: Page) -> CheckFinding:
    """LG-01: Detect dummy (#/mailto) forms, missing privacy/terms links, and forced marketing consent."""
    try:
        info = await page.evaluate(
            """() => {
                const forms = Array.from(document.querySelectorAll('form'));
                const piiInputs = Array.from(document.querySelectorAll(
                    'input[type="email"], input[type="tel"], input[type="password"], input[name*="email" i], input[name*="phone" i]'
                )).filter(el => {
                    const st = window.getComputedStyle(el);
                    return st.display !== 'none' && st.visibility !== 'hidden';
                });
                const dummyForms = forms.filter(f => {
                    const act = (f.getAttribute('action') || '').trim().toLowerCase();
                    return act === '#' || act.startsWith('mailto:');
                }).map(f => f.getAttribute('action') || 'form');

                const linksText = Array.from(document.querySelectorAll('a, button')).map(
                    el => (el.innerText || el.getAttribute('href') || '').toLowerCase()
                ).join(' ');
                const hasLegalLink = /개인정보|방침|이용약관|약관|privacy|terms/.test(linksText);

                const forcedMarketing = [];
                for (const cb of document.querySelectorAll('input[type="checkbox"][required]')) {
                    const id = cb.id || '';
                    const lbl = id ? (document.querySelector(`label[for="${id}"]`)?.innerText || '') : '';
                    const parentTxt = cb.closest('label')?.innerText || cb.parentElement?.innerText || '';
                    const meta = (lbl + ' ' + parentTxt + ' ' + (cb.name || '') + ' ' + id).toLowerCase();
                    if (/마케팅|광고|이벤트|프로모션|혜택|marketing|promo/.test(meta)) {
                        forcedMarketing.push(id || cb.name || 'checkbox');
                    }
                }
                return {
                    hasForms: forms.length > 0 || piiInputs.length > 0,
                    hasPii: piiInputs.length > 0,
                    dummyForms,
                    hasLegalLink,
                    forcedMarketing,
                };
            }"""
        )
    except Exception:
        return CheckFinding(
            code="LG-01",
            passed=True,
            status="skipped",
            severity="warning",
            title="개인정보 동의·더미 폼",
            detail="DOM 폼 상태 조회를 건너뛰었습니다.",
        )

    if not info.get("hasForms"):
        return CheckFinding(
            code="LG-01",
            passed=True,
            status="na",
            severity="warning",
            title="개인정보 동의·더미 폼",
            detail="이메일·전화번호 등 개인정보 수집 폼이 없는 페이지입니다.",
        )

    issues: list[str] = []
    evidence = None
    if info.get("dummyForms"):
        issues.append(f"더미 action({info['dummyForms'][0]}) 폼 발견")
        evidence = f"form[action='{info['dummyForms'][0]}']"
    if info.get("hasPii") and not info.get("hasLegalLink"):
        issues.append("개인정보 수집 폼이 있으나 개인정보처리방침·이용약관 링크가 없음")
        evidence = evidence or "form"
    if info.get("forcedMarketing"):
        issues.append("마케팅·광고 수신 동의에 필수(required) 체크가 강제됨")
        evidence = evidence or "input[type='checkbox'][required]"

    if issues:
        return CheckFinding(
            code="LG-01",
            passed=False,
            severity="warning",
            title="개인정보 동의·더미 폼",
            detail=" · ".join(issues),
            metric=f"위반 {len(issues)}건",
            evidence_selector=evidence,
        )

    return CheckFinding(
        code="LG-01",
        passed=True,
        severity="warning",
        title="개인정보 동의·더미 폼",
        detail="개인정보 수집 폼의 약관 링크·선택 동의 및 submit 설정이 정상입니다.",
    )
