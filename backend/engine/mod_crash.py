import asyncio
import base64
import re
from typing import Optional
from urllib.parse import urljoin, urlparse

import httpx
from playwright.async_api import Page

from backend.guards.domain_guard import DNS_FAIL_MSG, LOCAL_MSG, resolve_and_check_host
from backend.models import CheckFinding

ANALYTICS_BEACON_TOKENS = (
    "/collect",
    "posthog",
    "sentry",
    "vercel/insights",
    "/_vercel/insights",
    "google-analytics",
    "googletagmanager",
    "gtag",
    "amplitude",
    "mixpanel",
    "plausible",
    "clarity.ms",
)

SELF_ABORT_ERRORS = ("ERR_BLOCKED_BY_CLIENT", "ERR_ABORTED")


def _is_analytics_write(url: str) -> bool:
    low = (url or "").lower()
    return any(tok in low for tok in ANALYTICS_BEACON_TOKENS)


def _same_origin(url_a: str, url_b: str) -> bool:
    if not url_a:
        return True
    pa, pb = urlparse(url_a), urlparse(url_b)
    return (pa.scheme.lower(), pa.netloc.lower()) == (pb.scheme.lower(), pb.netloc.lower())


async def take_evidence_b64(page: Page) -> Optional[str]:
    try:
        raw = await page.screenshot(type="jpeg", quality=65, timeout=2500)
        return "data:image/jpeg;base64," + base64.b64encode(raw).decode("ascii")
    except Exception:
        return None


async def check_cr01_rage_click(page: Page, ctx) -> CheckFinding:
    """CR-01: Click top 2 independent CTA/submit buttons 5x at 150ms; fail if >=2 identical non-analytics writes."""
    targets = await page.evaluate(
        """() => {
            const utilityRe = /^(w-|h-|min-|max-|p-|px-|py-|pt-|pb-|pl-|pr-|m-|mx-|my-|mt-|mb-|ml-|mr-|text-|font-|bg-|border|rounded|flex|grid|inline|block|hidden|items-|justify-|gap-|space-|shadow|transition|duration|hover:|focus:|active:|disabled:|sm:|md:|lg:|xl:|dark:|group-hover:|cursor-|overflow|relative|absolute|fixed|sticky|z-|opacity-|select-)/;
            const describe = (el) => {
                const tag = el.tagName.toLowerCase();
                if (el.id) return '#' + el.id;
                const tid = el.getAttribute('data-testid');
                if (tid) return `[data-testid="${tid}"]`;
                if (el.name) return `${tag}[name="${el.name}"]`;
                const semanticCls = Array.from(el.classList || []).find(c => c && !utilityRe.test(c));
                if (semanticCls) return `${tag}.${semanticCls}`;
                const label = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 24);
                if (label) return `${tag}:has-text("${label}")`;
                return tag;
            };

            const candidates = Array.from(document.querySelectorAll(
                'button, input[type="submit"], [role="button"]'
            ));
            const scored = [];
            for (const el of candidates) {
                const rect = el.getBoundingClientRect();
                const style = window.getComputedStyle(el);
                if (rect.width < 20 || rect.height < 16) continue;
                if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) continue;
                if (style.pointerEvents === 'none' || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
                const txt = (el.innerText || el.value || '').trim();
                const cls = (el.className || '').toString();
                const id = el.id || '';
                let score = 0;
                if (el.type === 'submit') score += 50;
                if (/checkout|submit|order|pay|buy|save|confirm|결제|주문|제출|신청|가입|완료/i.test(txt + ' ' + cls + ' ' + id)) score += 40;
                if (el.closest('form')) score += 20;
                if (rect.top >= 0 && rect.top < window.innerHeight) score += 10;
                scored.push({ score, el, desc: describe(el), form: el.closest('form') });
            }
            scored.sort((a, b) => b.score - a.score);

            const picked = [];
            const seenForms = new Set();
            for (const item of scored) {
                if (item.form && seenForms.has(item.form) && picked.length >= 1) continue;
                if (item.form) seenForms.add(item.form);
                const attr = `cr01-${picked.length}`;
                item.el.setAttribute('data-ah-target', attr);
                picked.push({ attr, selector: item.desc });
                if (picked.length >= 2) break;
            }
            return picked;
        }"""
    )

    if not targets:
        return CheckFinding(
            code="CR-01",
            passed=True,
            status="na",
            severity="critical",
            title="광클 중복 발사",
            detail="클릭 가능한 제출/결제 버튼을 찾지 못해 검사 대상이 없습니다.",
        )

    for t in targets:
        attr = t["attr"]
        selector = t["selector"]
        start_idx = len(ctx.intercepted_writes)

        # Unblock BN-02 fixed overlays only for pointer pass-through after BN-02 already ran
        await page.evaluate(
            """(a) => {
                const btn = document.querySelector(`[data-ah-target="${a}"]`);
                if (!btn) return;
                const r = btn.getBoundingClientRect();
                const cx = r.left + r.width / 2;
                const cy = r.top + r.height / 2;
                for (let i = 0; i < 5; i++) {
                    const top = document.elementFromPoint(cx, cy);
                    if (!top || top === btn || btn.contains(top)) break;
                    let overlay = top;
                    while (overlay && overlay !== document.body) {
                        const st = window.getComputedStyle(overlay);
                        if (st.position === 'fixed' || st.position === 'sticky') {
                            overlay.style.pointerEvents = 'none';
                            break;
                        }
                        overlay = overlay.parentElement;
                    }
                    if (!overlay || overlay === document.body) break;
                }
            }""",
            attr,
        )

        loc = page.locator(f'[data-ah-target="{attr}"]').first
        for i in range(5):
            if i > 0:
                blocked_now = await page.evaluate(
                    """(a) => {
                        const el = document.querySelector(`[data-ah-target="${a}"]`);
                        if (!el) return true;
                        const st = window.getComputedStyle(el);
                        return Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true' || st.pointerEvents === 'none');
                    }""",
                    attr,
                )
                if blocked_now:
                    break
            try:
                await loc.click(timeout=400, no_wait_after=True)
            except Exception:
                break
            if i < 4:
                await asyncio.sleep(0.15)

        await asyncio.sleep(0.2)
        new_writes = [w for w in ctx.intercepted_writes[start_idx:] if not _is_analytics_write(w["url"])]

        counts: dict[str, int] = {}
        for w in new_writes:
            key = f"{w['method']} {w['normalized_endpoint']}"
            counts[key] = counts.get(key, 0) + 1

        dups = {k: v for k, v in counts.items() if v >= 2}
        if dups:
            worst_ep, worst_cnt = max(dups.items(), key=lambda x: x[1])
            shot = await take_evidence_b64(page)
            return CheckFinding(
                code="CR-01",
                passed=False,
                severity="critical",
                title="광클 중복 발사",
                detail=f"150ms 간격 5회 클릭 시 '{worst_ep}' 쓰기 요청이 {worst_cnt}회 중복 발사되었습니다.",
                metric=f"{worst_cnt}회 중복 발사",
                evidence_selector=selector,
                screenshot_b64=shot,
            )

    return CheckFinding(
        code="CR-01",
        passed=True,
        severity="critical",
        title="광클 중복 발사",
        detail="5회 연속 클릭에도 중복 쓰기 요청이 발생하지 않았습니다.",
        evidence_selector=targets[0]["selector"],
    )


async def check_cr02_input_bomb(page: Page, ctx) -> CheckFinding:
    """CR-02: Inject spaces, emojis, special chars, 5000-char payload into top 2 visible inputs."""
    targets = await page.evaluate(
        """() => {
            const utilityRe = /^(w-|h-|min-|max-|p-|px-|py-|m-|mx-|my-|text-|bg-|border|rounded|flex|grid)/;
            const describe = (el) => {
                const tag = el.tagName.toLowerCase();
                if (el.id) return '#' + el.id;
                const tid = el.getAttribute('data-testid');
                if (tid) return `[data-testid="${tid}"]`;
                if (el.name) return `${tag}[name="${el.name}"]`;
                const ph = (el.getAttribute('placeholder') || '').trim().slice(0, 20);
                if (ph) return `${tag}[placeholder*="${ph}"]`;
                const semanticCls = Array.from(el.classList || []).find(c => c && !utilityRe.test(c));
                return semanticCls ? `${tag}.${semanticCls}` : tag;
            };

            const els = Array.from(document.querySelectorAll(
                'textarea, input[type="text"], input[type="email"], input[type="search"], input[type="url"], input:not([type])'
            ));
            const picked = [];
            for (const el of els) {
                const rect = el.getBoundingClientRect();
                const style = window.getComputedStyle(el);
                if (rect.width < 20 || rect.height < 14) continue;
                if (style.display === 'none' || style.visibility === 'hidden') continue;
                if (el.disabled || el.readOnly) continue;
                const attr = `cr02-${picked.length}`;
                el.setAttribute('data-ah-input', attr);
                picked.push({ attr, selector: describe(el), inForm: Boolean(el.closest('form')) });
            }
            picked.sort((a, b) => Number(b.inForm) - Number(a.inForm));
            return picked.slice(0, 2);
        }"""
    )

    if not targets:
        return CheckFinding(
            code="CR-02",
            passed=True,
            status="na",
            severity="critical",
            title="입력 폭탄 & 런타임 에러",
            detail="노출된 텍스트 입력 필드가 없어 검사 대상이 없습니다.",
        )

    payloads = [" " * 300, "🔥💀🧨" * 40, "<>\"'\n\t" * 20, "A" * 5000]

    for t in targets:
        attr = t["attr"]
        selector = t["selector"]
        err_before_page = len(ctx.page_errors)
        err_before_console = len(ctx.console_errors)

        loc = page.locator(f'[data-ah-input="{attr}"]').first
        for p in payloads:
            try:
                await loc.fill(p, force=True, timeout=500)
                await page.evaluate(
                    """(a) => {
                        const el = document.querySelector(`[data-ah-input="${a}"]`);
                        if (el) {
                            el.dispatchEvent(new Event('input', { bubbles: true }));
                            el.dispatchEvent(new Event('change', { bubbles: true }));
                        }
                    }""",
                    attr,
                )
                await asyncio.sleep(0.04)
            except Exception:
                break

        new_page_errs = ctx.page_errors[err_before_page:]
        raw_console = ctx.console_errors[err_before_console:]
        same_origin_console = [
            c["text"]
            for c in raw_console
            if not any(tok in c["text"] for tok in SELF_ABORT_ERRORS)
            and _same_origin(c.get("url", ""), ctx.target_url)
        ]

        if new_page_errs:
            shot = await take_evidence_b64(page)
            return CheckFinding(
                code="CR-02",
                passed=False,
                severity="critical",
                title="입력 폭탄 & 런타임 에러",
                detail=f"장문·이모지·공백 300자 입력 주입 시 미처리 예외({len(new_page_errs)}건)가 터졌습니다: {new_page_errs[0][:140]}",
                metric=f"런타임 에러 {len(new_page_errs)}건",
                evidence_selector=selector,
                screenshot_b64=shot,
            )

        if same_origin_console:
            shot = await take_evidence_b64(page)
            return CheckFinding(
                code="CR-02",
                passed=False,
                severity="warning",
                title="입력 폭탄 & 런타임 에러",
                detail=f"입력 폭탄 주입 시 자사 콘솔 에러({len(same_origin_console)}건)가 발생했습니다: {same_origin_console[0][:140]}",
                metric=f"콘솔 에러 {len(same_origin_console)}건",
                evidence_selector=selector,
                screenshot_b64=shot,
            )

    return CheckFinding(
        code="CR-02",
        passed=True,
        severity="critical",
        title="입력 폭탄 & 런타임 에러",
        detail="공백 300자·이모지·특수문자·5,000자 입력 폭탄에도 런타임 예외가 발생하지 않았습니다.",
        evidence_selector=targets[0]["selector"],
    )


async def _fetch_og_image_ok(resolved_og: str, allow_internal_demo: bool, demo_origin: str) -> tuple[bool, str]:
    """Follow up to 3 hops with per-hop SSRF validation; require HTTP 200, image/* MIME, and <=5MB."""
    cur = resolved_og
    async with httpx.AsyncClient(timeout=2.2, follow_redirects=False, trust_env=False) as client:
        for _ in range(3):
            parsed = urlparse(cur)
            if parsed.scheme.lower() not in ("http", "https") or not parsed.hostname:
                return False, "og:image URL 형식이 올바르지 않음"
            is_demo = allow_internal_demo and cur.startswith(demo_origin)
            if not is_demo:
                ok, err_msg = resolve_and_check_host(parsed.hostname)
                if not ok:
                    if err_msg == DNS_FAIL_MSG:
                        return False, f"og:image 도메인 DNS 조회 실패({parsed.hostname})"
                    if err_msg == LOCAL_MSG:
                        return False, "og:image 내부 IP/로컬 주소 차단"
                    return False, "og:image 주소 검증 실패"
            resp = await client.get(cur)
            if resp.status_code in (301, 302, 303, 307, 308):
                loc = resp.headers.get("location")
                if not loc:
                    return False, f"og:image 리다이렉트 위치 누락(HTTP {resp.status_code})"
                cur = urljoin(cur, loc)
                continue
            if resp.status_code >= 400:
                return False, f"og:image 응답 실패(HTTP {resp.status_code})"
            ctype = resp.headers.get("content-type", "").lower()
            if not ctype.startswith("image/"):
                return False, f"og:image가 이미지가 아님({ctype or 'unknown'})"
            if len(resp.content) > 5 * 1024 * 1024:
                return False, "og:image 5MB 용량 초과"
            return True, ""
    return False, "og:image 리다이렉트 횟수 초과"


async def check_cr03_assets_and_og(page: Page, ctx) -> CheckFinding:
    """CR-03: Visible broken images & 1st-party 4xx+ (critical) vs OG card / favicon / 3rd-party (warning)."""
    dom_info = await page.evaluate(
        """() => {
            const brokenImgs = [];
            for (const img of document.querySelectorAll('img')) {
                const st = window.getComputedStyle(img);
                const r = img.getBoundingClientRect();
                if (st.display === 'none' || st.visibility === 'hidden') continue;
                if (r.width <= 1 && r.height <= 1) continue;
                if (img.complete && img.naturalWidth === 0) {
                    brokenImgs.push(img.getAttribute('src') || 'img');
                }
            }
            const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
            const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
            return { brokenImgs, ogTitle: ogTitle.trim(), ogImage: ogImage.trim() };
        }"""
    )

    critical_issues: list[str] = []
    warning_issues: list[str] = []
    selector = None

    if dom_info["brokenImgs"]:
        critical_issues.append(f"깨진 이미지 {len(dom_info['brokenImgs'])}건")
        selector = f"img[src='{dom_info['brokenImgs'][0]}']"

    core_1p_failed = []
    soft_failed = []
    for r in ctx.responses:
        if r["status"] >= 400 and r["resource_type"] in ("image", "document", "script", "stylesheet"):
            is_favicon = urlparse(r["url"]).path.lower().endswith("favicon.ico")
            if _same_origin(r["url"], ctx.target_url) and not is_favicon:
                core_1p_failed.append(r)
            else:
                soft_failed.append(r)

    if core_1p_failed:
        critical_issues.append(f"자사 핵심 에셋 4xx+ {len(core_1p_failed)}건")
        selector = selector or "img, link, script"
    if soft_failed:
        warning_issues.append(f"외부/파비콘 에셋 4xx+ {len(soft_failed)}건")
        selector = selector or "link[rel*='icon'], img"

    if not dom_info["ogTitle"]:
        warning_issues.append("og:title 누락")
        selector = selector or "meta[property='og:title']"

    og_image = dom_info["ogImage"]
    if not og_image:
        warning_issues.append("og:image 누락")
        selector = selector or "meta[property='og:image']"
    else:
        resolved_og = urljoin(ctx.target_url, og_image)
        try:
            ok_og, og_err = await _fetch_og_image_ok(resolved_og, ctx.allow_internal_demo, ctx.demo_origin)
            if not ok_og:
                warning_issues.append(og_err)
                selector = selector or "meta[property='og:image']"
        except Exception:
            warning_issues.append("og:image 연결 실패")
            selector = selector or "meta[property='og:image']"

    all_issues = critical_issues + warning_issues
    if all_issues:
        shot = await take_evidence_b64(page)
        sev = "critical" if critical_issues else "warning"
        return CheckFinding(
            code="CR-03",
            passed=False,
            severity=sev,
            title="유령 에셋 & 공유 카드 파손",
            detail=" · ".join(all_issues) + " 확인됨.",
            metric=all_issues[0] + (f" 외 {len(all_issues) - 1}건" if len(all_issues) > 1 else ""),
            evidence_selector=selector,
            screenshot_b64=shot,
        )

    return CheckFinding(
        code="CR-03",
        passed=True,
        severity="critical",
        title="유령 에셋 & 공유 카드 파손",
        detail="깨진 에셋 없이 og:title 및 og:image 응답이 모두 정상입니다.",
    )


STACK_TRACE_PATTERNS = [
    ("Python Traceback", re.compile(r"Traceback \(most recent call last\):")),
    ("Node.js 스택/경로", re.compile(r"at Object\.<anonymous>|at Module\._compile|node_modules/[^\s\"'<>]+:\d+:\d+")),
    ("DB 에러 메시지", re.compile(r"PostgreSQL.*ERROR:|SQLSTATE\[|PrismaClientKnownRequestError")),
    ("디버거 노출", re.compile(r"Werkzeug Debugger|__next_error__.*\"stack\"")),
]


def check_cr04_stack_traces(ctx) -> CheckFinding:
    """CR-04: Passive scan of 4xx/5xx bodies and HTML for server stack traces or debug errors."""
    hits: list[str] = []
    hit_url = None
    for item in getattr(ctx, "error_bodies", []):
        txt = item.get("text", "")
        if not txt:
            continue
        for label, pat in STACK_TRACE_PATTERNS:
            if pat.search(txt):
                hits.append(label)
                hit_url = hit_url or item.get("url")
                break

    unique_hits = list(dict.fromkeys(hits))
    if unique_hits:
        return CheckFinding(
            code="CR-04",
            passed=False,
            severity="warning",
            title="스택 트레이스·디버그 노출",
            detail=f"응답 본문에서 서버 내부 오류({', '.join(unique_hits)})가 노출되었습니다.",
            metric=f"스택 노출 {len(unique_hits)}건",
            evidence_selector=hit_url,
        )

    return CheckFinding(
        code="CR-04",
        passed=True,
        severity="warning",
        title="스택 트레이스·디버그 노출",
        detail="서버 스택 트레이스나 DB 내부 오류 메시지가 노출되지 않았습니다.",
    )
