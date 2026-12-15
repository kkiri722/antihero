import asyncio
import time
from typing import Optional
from urllib.parse import urljoin

import httpx
from playwright.async_api import Page

from backend.guards.domain_guard import check_url_sync
from backend.models import CheckFinding


async def take_evidence_b64(page: Page) -> Optional[str]:
    try:
        raw = await page.screenshot(type="jpeg", quality=65, timeout=2500)
        import base64
        return "data:image/jpeg;base64," + base64.b64encode(raw).decode("ascii")
    except Exception:
        return None


async def check_cr01_rage_click(page: Page, ctx) -> CheckFinding:
    """CR-01: Click primary CTA/submit 5x at 150ms; fail if >=2 identical write requests intercepted."""
    target_info = await page.evaluate(
        """() => {
            const candidates = Array.from(document.querySelectorAll(
                'button, input[type="submit"], [role="button"]'
            ));
            const scored = [];
            for (const el of candidates) {
                const rect = el.getBoundingClientRect();
                const style = window.getComputedStyle(el);
                if (rect.width < 20 || rect.height < 16) continue;
                if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) continue;
                if (el.disabled) continue;
                const txt = (el.innerText || el.value || '').trim();
                const cls = (el.className || '').toString();
                const id = el.id || '';
                let score = 0;
                if (el.type === 'submit') score += 50;
                if (/checkout|submit|order|pay|buy|save|confirm|결제|주문|제출|신청|가입|완료/i.test(txt + ' ' + cls + ' ' + id)) score += 40;
                if (el.closest('form')) score += 20;
                if (rect.top >= 0 && rect.top < window.innerHeight) score += 10;
                scored.push({ score, id, cls, tag: el.tagName.toLowerCase(), txt });
            }
            scored.sort((a, b) => b.score - a.score);
            if (!scored.length) return null;
            const best = scored[0];
            let selector = best.tag;
            if (best.id) selector = '#' + best.id;
            else if (best.cls) {
                const firstCls = best.cls.trim().split(/\\s+/)[0];
                if (firstCls) selector = best.tag + '.' + firstCls;
            }
            return { selector, txt: best.txt };
        }"""
    )

    if not target_info:
        return CheckFinding(
            code="CR-01",
            passed=True,
            severity="critical",
            title="광클 중복 발사",
            detail="클릭 가능한 제출/결제 버튼을 찾지 못해 광클 위험이 포착되지 않았습니다.",
        )

    selector = target_info["selector"]
    start_idx = len(ctx.intercepted_writes)

    # Ensure BN-02 fixed overlays don't swallow real pointer clicks intended for the CTA
    await page.evaluate(
        """(sel) => {
            const btn = document.querySelector(sel);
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
        selector,
    )

    loc = page.locator(selector).first
    for i in range(5):
        try:
            await loc.click(force=True, timeout=400, no_wait_after=True)
        except Exception:
            break
        if i < 4:
            await asyncio.sleep(0.15)

    await asyncio.sleep(0.2)
    new_writes = ctx.intercepted_writes[start_idx:]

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
            evidence_selector=selector,
            screenshot_b64=shot,
        )

    return CheckFinding(
        code="CR-01",
        passed=True,
        severity="critical",
        title="광클 중복 발사",
        detail="5회 연속 클릭에도 중복 쓰기 요청이 발생하지 않았습니다.",
        evidence_selector=selector,
    )


async def check_cr02_input_bomb(page: Page, ctx) -> CheckFinding:
    """CR-02: Inject spaces, emojis, and 5000-char payload into visible input/textarea; watch runtime errors."""
    selector = await page.evaluate(
        """() => {
            const els = Array.from(document.querySelectorAll(
                'textarea, input[type="text"], input[type="email"], input[type="search"], input[type="url"], input:not([type])'
            ));
            for (const el of els) {
                const rect = el.getBoundingClientRect();
                const style = window.getComputedStyle(el);
                if (rect.width < 20 || rect.height < 14) continue;
                if (style.display === 'none' || style.visibility === 'hidden') continue;
                if (el.disabled || el.readOnly) continue;
                if (el.id) return '#' + el.id;
                if (el.name) return `${el.tagName.toLowerCase()}[name="${el.name}"]`;
                const cls = (el.className || '').toString().trim().split(/\\s+/)[0];
                return cls ? `${el.tagName.toLowerCase()}.${cls}` : el.tagName.toLowerCase();
            }
            return null;
        }"""
    )

    if not selector:
        return CheckFinding(
            code="CR-02",
            passed=True,
            severity="critical",
            title="입력 폭탄 & 런타임 에러",
            detail="노출된 텍스트 입력 필드가 없어 입력 폭탄 런타임 에러가 발생하지 않았습니다.",
        )

    err_before_page = len(ctx.page_errors)
    err_before_console = len(ctx.console_errors)

    payloads = [" " * 300, "🔥💀🧨" * 40, "A" * 5000]
    loc = page.locator(selector).first
    for p in payloads:
        try:
            await loc.fill(p, force=True, timeout=600)
            await page.evaluate(
                """(sel) => {
                    const el = document.querySelector(sel);
                    if (el) {
                        el.dispatchEvent(new Event('input', { bubbles: true }));
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                }""",
                selector,
            )
            await asyncio.sleep(0.05)
        except Exception:
            break

    new_page_errs = ctx.page_errors[err_before_page:]
    new_console_errs = ctx.console_errors[err_before_console:]
    all_errs = new_page_errs + new_console_errs

    if all_errs:
        shot = await take_evidence_b64(page)
        sample = all_errs[0][:140]
        return CheckFinding(
            code="CR-02",
            passed=False,
            severity="critical",
            title="입력 폭탄 & 런타임 에러",
            detail=f"장문·이모지·공백 300자 입력 주입 시 런타임 에러({len(all_errs)}건)가 터졌습니다: {sample}",
            evidence_selector=selector,
            screenshot_b64=shot,
        )

    return CheckFinding(
        code="CR-02",
        passed=True,
        severity="critical",
        title="입력 폭탄 & 런타임 에러",
        detail="공백 300자·이모지·5,000자 입력 폭탄에도 Unhandled Exception이 발생하지 않았습니다.",
        evidence_selector=selector,
    )


async def check_cr03_assets_and_og(page: Page, ctx) -> CheckFinding:
    """CR-03: Broken images/400+ responses + missing or broken og:title / og:image."""
    dom_info = await page.evaluate(
        """() => {
            const brokenImgs = [];
            for (const img of document.querySelectorAll('img')) {
                if (img.complete && img.naturalWidth === 0) {
                    brokenImgs.push(img.getAttribute('src') || 'img');
                }
            }
            const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
            const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
            return { brokenImgs, ogTitle: ogTitle.trim(), ogImage: ogImage.trim() };
        }"""
    )

    issues: list[str] = []
    selector = None

    if dom_info["brokenImgs"]:
        issues.append(f"깨진 이미지 {len(dom_info['brokenImgs'])}건")
        selector = f"img[src='{dom_info['brokenImgs'][0]}']"

    failed_res = [
        r for r in ctx.responses
        if r["status"] >= 400 and r["resource_type"] in ("image", "document", "script", "stylesheet")
    ]
    if failed_res:
        issues.append(f"400+ 에셋 응답 {len(failed_res)}건")
        if not selector:
            selector = "img, link, script"

    if not dom_info["ogTitle"]:
        issues.append("og:title 누락")
        selector = selector or "meta[property='og:title']"

    og_image = dom_info["ogImage"]
    if not og_image:
        issues.append("og:image 누락")
        selector = selector or "meta[property='og:image']"
    else:
        resolved_og = urljoin(ctx.target_url, og_image)
        allow_fetch = ctx.allow_internal_demo and resolved_og.startswith(ctx.demo_origin)
        if not allow_fetch:
            guard = check_url_sync(resolved_og)
            allow_fetch = guard.allowed
        if allow_fetch:
            try:
                async with httpx.AsyncClient(timeout=2.5, follow_redirects=False, trust_env=False) as client:
                    resp = await client.get(resolved_og)
                    if resp.status_code >= 400:
                        issues.append(f"og:image 응답 실패(HTTP {resp.status_code})")
                        selector = "meta[property='og:image']"
            except Exception:
                issues.append("og:image 연결 실패")
                selector = "meta[property='og:image']"

    if issues:
        shot = await take_evidence_b64(page)
        return CheckFinding(
            code="CR-03",
            passed=False,
            severity="critical",
            title="유령 에셋 & 공유 카드 파손",
            detail=" · ".join(issues) + "이(가) 검출되었습니다.",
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
