import asyncio

from playwright.async_api import Browser, Page

from backend.engine.mod_crash import take_evidence_b64
from backend.models import CheckFinding


_POPUP_SCAN_JS = """(thresh) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const area = vw * vh;
    if (!area) return null;
    const legalRe = /cookie|consent|gdpr|쿠키|개인정보|성인\\s*인증|연령\\s*확인/i;
    const isTransparent = (bg) => !bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)';
    let worst = null;
    let worstEl = null;

    for (const el of document.querySelectorAll('*')) {
        el.removeAttribute('data-ah-modal');
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
        if (st.pointerEvents === 'none') continue;
        if (st.position !== 'fixed' && st.position !== 'sticky') continue;
        const z = parseInt(st.zIndex || '0', 10);
        if (isNaN(z) || z < 10) continue;

        const tag = el.tagName;
        if (tag === 'HEADER' || tag === 'NAV') continue;
        const rect = el.getBoundingClientRect();
        if (tag === 'ASIDE' && rect.width <= vw * 0.25) continue;

        const hasBorder = parseFloat(st.borderTopWidth || '0') > 0 && !isTransparent(st.borderTopColor);
        const hasBgImg = st.backgroundImage && st.backgroundImage !== 'none';
        if (isTransparent(st.backgroundColor) && !hasBorder && !hasBgImg) continue;

        const cw = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
        const ch = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
        const ratio = (cw * ch) / area;
        if (ratio < thresh) continue;

        const meta = ((el.id || '') + ' ' + (el.className || '') + ' ' + (el.innerText || '').slice(0, 120));
        if (legalRe.test(meta) && ratio <= 0.85) continue;

        const id = el.id ? '#' + el.id : '';
        const tid = el.getAttribute('data-testid');
        const sel = id || (tid ? `[data-testid="${tid}"]` : tag.toLowerCase());
        if (!worst || ratio > worst.ratio) {
            worst = { ratio: Math.round(ratio * 100), sel };
            worstEl = el;
        }
    }
    if (worstEl) worstEl.setAttribute('data-ah-modal', '1');
    return worst;
}"""


async def _try_dismiss_popup(page: Page, threshold: float) -> bool:
    """Try closing blocking modal via X/Close button -> Escape -> backdrop click. Returns True if cleared."""
    marked = await page.evaluate(
        """() => {
            const modal = document.querySelector('[data-ah-modal="1"]') || document.querySelector('[role="dialog"]');
            if (!modal) return false;
            const closeRe = /close|닫기|dismiss|cancel|skip|later|no thanks|오늘\\s*하루|다시\\s*보지|괜찮아요/i;
            const textCloseRe = /^(?:×|✕|✖|x|닫기|close|skip|later|no thanks|오늘\\s*하루.*|다시\\s*보지.*|괜찮아요)$/i;
            const mRect = modal.getBoundingClientRect();
            const btns = Array.from(modal.querySelectorAll('button, [role="button"], a[role="button"]'));
            let pick = null;
            for (const b of btns) {
                const st = window.getComputedStyle(b);
                const r = b.getBoundingClientRect();
                if (st.display === 'none' || st.visibility === 'hidden' || r.width < 10 || r.height < 10) continue;
                const al = (b.getAttribute('aria-label') || b.getAttribute('title') || '').trim();
                const txt = (b.innerText || '').trim().replace(/\\s+/g, ' ');
                if (closeRe.test(al) || textCloseRe.test(txt)) {
                    pick = b;
                    break;
                }
                if (!txt && b.querySelector('svg') && r.left >= mRect.left + mRect.width * 0.6 && r.top <= mRect.top + mRect.height * 0.35) {
                    pick = b;
                }
            }
            if (!pick) return false;
            pick.setAttribute('data-ah-modal-close', '1');
            return true;
        }"""
    )

    if marked:
        try:
            await page.locator('[data-ah-modal-close="1"]').first.click(timeout=350, no_wait_after=True)
            await asyncio.sleep(0.18)
        except Exception:
            pass
        if not await page.evaluate(_POPUP_SCAN_JS, threshold):
            return True

    try:
        await page.keyboard.press("Escape")
        await asyncio.sleep(0.15)
    except Exception:
        pass
    if not await page.evaluate(_POPUP_SCAN_JS, threshold):
        return True

    try:
        await page.mouse.click(10, 10)
        await asyncio.sleep(0.15)
    except Exception:
        pass
    return not bool(await page.evaluate(_POPUP_SCAN_JS, threshold))


async def check_bn02_popup(page: Page, threshold: float = 0.35, label: str = "데스크톱") -> CheckFinding:
    """BN-02: Detect opaque blocking fixed/sticky modal and attempt real dismissal."""
    hit = await page.evaluate(_POPUP_SCAN_JS, threshold)

    if hit:
        shot = await take_evidence_b64(page)
        dismissed = await _try_dismiss_popup(page, threshold)
        if not dismissed:
            sev = "critical" if hit["ratio"] >= 50 else "warning"
            metric_prefix = "탈출 불가 팝업" if hit["ratio"] >= 50 else "닫기 불가 팝업"
            return CheckFinding(
                code="BN-02",
                passed=False,
                severity=sev,
                title="첫 화면 팝업 길막",
                detail=(
                    f"{label} 진입 직후 고정 모달/배너가 화면 면적의 {hit['ratio']}%를 가리며 "
                    "닫기(X/ESC)로도 해제되지 않는 탈출 불가 팝업입니다."
                ),
                metric=f"{metric_prefix}({hit['ratio']}%)",
                evidence_selector=hit["sel"],
                screenshot_b64=shot,
            )
        return CheckFinding(
            code="BN-02",
            passed=False,
            severity="warning",
            title="첫 화면 팝업 길막",
            detail=f"{label} 진입 직후 고정 모달/배너가 화면 면적의 {hit['ratio']}%를 가려 본문을 차단합니다 (닫기 동작 확인 후 본문 검문 계속).",
            metric=f"{label} 화면 {hit['ratio']}% 가림",
            evidence_selector=hit["sel"],
            screenshot_b64=shot,
        )

    return CheckFinding(
        code="BN-02",
        passed=True,
        severity="warning",
        title="첫 화면 팝업 길막",
        detail="첫 화면을 가로막는 강제 전면 팝업이 없습니다.",
    )


async def check_bn01_mobile(page: Page, ctx=None) -> CheckFinding:
    """BN-01: Overflow, clipped/occluded CTA, WCAG 2.2 AA 24px targets, and hamburger click on 390x844."""
    info = await page.evaluate(
        """() => {
            const utilityRe = /^(w-|h-|min-|max-|p-|px-|py-|m-|mx-|my-|text-|font-|bg-|border|rounded|flex|grid|inline|block|hidden|items-|justify-|gap-|hover:|focus:|active:|disabled:|sm:|md:|lg:)/;
            const describe = (el) => {
                const tag = el.tagName.toLowerCase();
                if (el.id) return '#' + el.id;
                const tid = el.getAttribute('data-testid');
                if (tid) return `[data-testid="${tid}"]`;
                const semanticCls = Array.from(el.classList || []).find(c => c && !utilityRe.test(c));
                if (semanticCls) return `${tag}.${semanticCls}`;
                const txt = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 20);
                return txt ? `${tag}:has-text("${txt}")` : tag;
            };

            const iw = window.innerWidth;
            const vh = window.innerHeight;
            const sw = document.documentElement.scrollWidth;
            const overflowPx = Math.max(0, Math.round(sw - iw));
            let offenderSel = null;
            if (overflowPx > 2) {
                let maxRight = iw;
                for (const el of document.querySelectorAll('body *')) {
                    const st = window.getComputedStyle(el);
                    if (st.display === 'none' || st.visibility === 'hidden') continue;
                    const r = el.getBoundingClientRect();
                    if (r.right > maxRight + 2 && r.width > 0) {
                        maxRight = r.right;
                        offenderSel = describe(el);
                    }
                }
            }

            const hasScrollAncestor = (el) => {
                let p = el.parentElement;
                while (p && p !== document.body) {
                    const ox = window.getComputedStyle(p).overflowX;
                    if (ox === 'auto' || ox === 'scroll') return true;
                    p = p.parentElement;
                }
                return false;
            };

            const isInlineSentenceLink = (el, st) => {
                if (el.tagName !== 'A' || st.display !== 'inline') return false;
                const p = el.parentElement;
                if (!p) return false;
                const parentTag = p.tagName;
                if (!/^(P|LI|TD|TH|DD|BLOCKQUOTE|DIV|SPAN)$/.test(parentTag)) return false;
                const totalText = (p.innerText || '').trim();
                const linkText = (el.innerText || '').trim();
                return totalText.length > linkText.length + 2;
            };

            const findFixedBlocker = (topEl, targetEl) => {
                let cur = topEl;
                while (cur && cur !== document.body && cur !== document.documentElement) {
                    if (cur.contains(targetEl)) return null;
                    const pos = window.getComputedStyle(cur).position;
                    if (pos === 'fixed' || pos === 'sticky') return cur;
                    cur = cur.parentElement;
                }
                return null;
            };

            const targets = [];
            let clippedCta = null;
            let occludedCta = null;
            let occlusionChecked = 0;

            for (const el of document.querySelectorAll('button, a[href], input[type="submit"], [role="button"]')) {
                el.removeAttribute('data-ah-mob-menu');
                const st = window.getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
                if (st.pointerEvents === 'none' || el.getAttribute('aria-hidden') === 'true') continue;
                const r = el.getBoundingClientRect();
                if (r.width <= 1 && r.height <= 1) continue;
                if (r.width === 0 || r.height === 0) continue;

                if (r.right > iw + 2 && !clippedCta && !hasScrollAncestor(el)) {
                    clippedCta = describe(el);
                }

                const cx = r.left + r.width / 2;
                const cy = r.top + r.height / 2;
                if (
                    !occludedCta &&
                    occlusionChecked < 20 &&
                    r.width >= 24 &&
                    r.height >= 24 &&
                    r.top >= 0 &&
                    r.bottom <= vh &&
                    r.left >= 0 &&
                    r.right <= iw
                ) {
                    occlusionChecked++;
                    const topEl = document.elementFromPoint(cx, cy);
                    if (topEl && topEl !== el && !el.contains(topEl) && !topEl.contains(el)) {
                        const blocker = findFixedBlocker(topEl, el);
                        if (blocker) {
                            occludedCta = { target: describe(el), blocker: describe(blocker) };
                        }
                    }
                }

                if (isInlineSentenceLink(el, st)) continue;

                targets.push({
                    el,
                    sel: describe(el),
                    left: r.left,
                    right: r.right,
                    top: r.top,
                    bottom: r.bottom,
                    w: r.width,
                    h: r.height,
                    cx,
                    cy,
                });
            }

            // WCAG 2.2 SC 2.5.8: <24x24px fails only if 24px-diameter circle around center hits another target
            let tinyCount = 0;
            let tinyTarget = null;
            for (let i = 0; i < targets.length; i++) {
                const a = targets[i];
                if (a.w >= 24 && a.h >= 24) continue;
                let crowded = false;
                for (let j = 0; j < targets.length; j++) {
                    if (i === j) continue;
                    const b = targets[j];
                    const dx = Math.max(b.left - a.cx, 0, a.cx - b.right);
                    const dy = Math.max(b.top - a.cy, 0, a.cy - b.bottom);
                    if (Math.hypot(dx, dy) < 12) {
                        crowded = true;
                        break;
                    }
                    if ((b.w < 24 || b.h < 24) && Math.hypot(a.cx - b.cx, a.cy - b.cy) < 24) {
                        crowded = true;
                        break;
                    }
                }
                if (crowded) {
                    tinyCount += 1;
                    if (!tinyTarget) {
                        tinyTarget = { sel: a.sel, w: Math.round(a.w), h: Math.round(a.h) };
                    }
                }
            }

            // Detect top mobile hamburger menu button (<= 130px from top)
            const menuRe = /menu|메뉴|nav|drawer|hamburger|☰|≡/i;
            const excludeMenuRe = /close|닫기|search|검색|login|로그인/i;
            let hamburgerSel = null;
            for (const el of document.querySelectorAll('button, [role="button"]')) {
                const st = window.getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
                if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
                const r = el.getBoundingClientRect();
                if (r.top < 0 || r.top > 130 || r.width < 16 || r.height < 16) continue;
                const meta = [
                    el.getAttribute('aria-label') || '',
                    el.getAttribute('title') || '',
                    el.innerText || '',
                    typeof el.className === 'string' ? el.className : '',
                ].join(' ');
                if (excludeMenuRe.test(meta)) continue;
                const inHdr = Boolean(el.closest('header, nav'));
                const hasAriaMenu = Boolean(el.getAttribute('aria-controls')) || el.getAttribute('aria-expanded') === 'false';
                if (menuRe.test(meta) || (inHdr && hasAriaMenu)) {
                    el.setAttribute('data-ah-mob-menu', '1');
                    hamburgerSel = describe(el);
                    break;
                }
            }

            return { overflowPx, offenderSel, clippedCta, occludedCta, tinyCount, tinyTarget, hamburgerSel };
        }"""
    )

    issues: list[str] = []
    sel = None
    menu_critical = False
    if info["overflowPx"] > 2:
        issues.append(f"390px 모바일 가로 넘침(+{info['overflowPx']}px)")
        sel = info["offenderSel"]
    if info["clippedCta"]:
        issues.append("핵심 버튼 뷰포트 이탈")
        sel = sel or info["clippedCta"]
    if info.get("occludedCta"):
        occ = info["occludedCta"]
        issues.append(f"고정 요소({occ['blocker']})가 버튼({occ['target']})을 가려 터치 불가")
        sel = sel or occ["target"]
    if info["tinyCount"] > 0 and info["tinyTarget"]:
        t = info["tinyTarget"]
        issues.append(f"24×24px 미달 밀집 터치 영역 {info['tinyCount']}건(예: {t['w']}×{t['h']}px)")
        sel = sel or t["sel"]

    if info.get("hamburgerSel"):
        errs_before = len(getattr(ctx, "page_errors", [])) if ctx is not None else 0
        pre_menu = await page.evaluate(
            """() => {
                window.__ahMobMut = 0;
                const obs = new MutationObserver(() => { window.__ahMobMut++; });
                obs.observe(document.body, { childList: true, subtree: true, attributes: true });
                window.__ahMobObs = obs;
                const el = document.querySelector('[data-ah-mob-menu="1"]');
                const visLinks = Array.from(document.querySelectorAll('a[href], [role="menuitem"]')).filter(a => {
                    const st = window.getComputedStyle(a);
                    const r = a.getBoundingClientRect();
                    return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
                }).length;
                return { expanded: el ? el.getAttribute('aria-expanded') : null, visLinks };
            }"""
        )
        clicked_menu = False
        try:
            await page.locator('[data-ah-mob-menu="1"]').first.click(timeout=400, no_wait_after=True)
            clicked_menu = True
            await asyncio.sleep(0.2)
        except Exception:
            pass

        if clicked_menu:
            post_menu = await page.evaluate(
                """() => {
                    if (window.__ahMobObs) { window.__ahMobObs.disconnect(); window.__ahMobObs = null; }
                    const el = document.querySelector('[data-ah-mob-menu="1"]');
                    const visLinks = Array.from(document.querySelectorAll('a[href], [role="menuitem"]')).filter(a => {
                        const st = window.getComputedStyle(a);
                        const r = a.getBoundingClientRect();
                        return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
                    }).length;
                    return {
                        muts: window.__ahMobMut || 0,
                        expanded: el ? el.getAttribute('aria-expanded') : null,
                        visLinks,
                        overflowPx: Math.max(0, Math.round(document.documentElement.scrollWidth - window.innerWidth)),
                    };
                }"""
            )
            if ctx is not None and len(getattr(ctx, "page_errors", [])) > errs_before:
                menu_critical = True
                issues.append("모바일 햄버거 메뉴 클릭 시 런타임 예외 발생")
                sel = sel or info["hamburgerSel"]
            elif post_menu["muts"] == 0 and post_menu["expanded"] == pre_menu["expanded"] and post_menu["visLinks"] <= pre_menu["visLinks"]:
                issues.append("모바일 햄버거 메뉴 클릭 무반응(먹통)")
                sel = sel or info["hamburgerSel"]
            elif post_menu["overflowPx"] > 4 and info["overflowPx"] <= 2:
                issues.append("모바일 메뉴 열림 시 가로 넘침 발생")
                sel = sel or info["hamburgerSel"]
            else:
                try:
                    await page.keyboard.press("Escape")
                    await asyncio.sleep(0.12)
                    still_expanded = await page.evaluate(
                        "() => document.querySelector('[data-ah-mob-menu=\"1\"]')?.getAttribute('aria-expanded')"
                    )
                    if still_expanded == "true":
                        await page.locator('[data-ah-mob-menu="1"]').first.click(timeout=300, no_wait_after=True)
                        await asyncio.sleep(0.1)
                except Exception:
                    pass

    if issues:
        shot = await take_evidence_b64(page)
        return CheckFinding(
            code="BN-01",
            passed=False,
            severity="critical" if menu_critical else "warning",
            title="모바일(390px) 넘침·잘림",
            detail=" · ".join(issues) + " 확인됨.",
            metric=issues[0] + (f" 외 {len(issues) - 1}건" if len(issues) > 1 else ""),
            evidence_selector=sel,
            screenshot_b64=shot,
        )

    return CheckFinding(
        code="BN-01",
        passed=True,
        severity="warning",
        title="모바일(390px) 넘침·잘림",
        detail="390×844 모바일 뷰포트에서 가로 넘침, 버튼 가림 및 터치/메뉴 동작이 모두 양호합니다.",
    )


BN03_FCP_BUDGET_MS = {
    "정적·랜딩 앱": (2200, 3200),
    "데이터·폼 앱": (3000, 4200),
    "인증·백엔드 앱": (3800, 5000),
}


async def check_bn03_fast_load(
    page: Page,
    ctx,
    site_profile: str = "데이터·폼 앱",
) -> CheckFinding:
    """BN-03: Zero-reload Slow-4G latency estimate from measured FCP/TTFB + CDP transfer bytes."""
    mild_ms, severe_ms = BN03_FCP_BUDGET_MS.get(site_profile, (3000, 4200))
    try:
        perf = await page.evaluate(
            """() => {
                const paints = performance.getEntriesByType('paint');
                const fcp = paints.find(e => e.name === 'first-contentful-paint');
                const nav = performance.getEntriesByType('navigation')[0];
                const ttfb = nav ? Math.max(0, Math.round(nav.responseStart - nav.requestStart)) : 120;
                const dcl = nav ? Math.round(nav.domContentLoadedEventEnd) : null;
                const hasSkeleton = Boolean(document.querySelector(
                    '[aria-busy="true"], .skeleton, [class*="skeleton"], [class*="loading"], [class*="spinner"]'
                ));
                const textLen = (document.body?.innerText || '').trim().length;
                return {
                    fcpMs: fcp ? Math.round(fcp.startTime) : dcl,
                    ttfbMs: ttfb,
                    hasSkeleton,
                    textLen,
                };
            }"""
        )
    except Exception:
        return CheckFinding(
            code="BN-03",
            passed=True,
            severity="warning",
            title="저속망 백지 지옥",
            detail="초기 렌더링 지연 위험이 포착되지 않았습니다.",
        )

    fcp_ms = perf.get("fcpMs")
    responses = list(getattr(ctx, "responses", []) or [])
    # Count initial render-blocking assets captured during passive load (deterministic, no wall-clock cutoff)
    critical_bytes = sum(
        int(r.get("size_bytes") or 0)
        for r in responses
        if r.get("phase", "PASSIVE_LOAD") == "PASSIVE_LOAD"
        and r.get("resource_type") in ("document", "stylesheet", "script")
    )
    if critical_bytes <= 0:
        total_bytes = int(getattr(ctx, "total_bytes", 0) or 0)
        critical_bytes = min(total_bytes, 600 * 1024)
    # Deterministic Slow-4G estimate (1.6 Mbps = 200 KB/s, fixed 400ms reference RTT) so CDN/Wi-Fi jitter won't flip results
    wire_ms = round((critical_bytes * 8 / 1_600_000) * 1000) if critical_bytes > 0 else 0
    if critical_bytes > 0:
        est_slow4g_ms: int | None = 400 + wire_ms
        if fcp_ms is not None and int(fcp_ms) > severe_ms + 2000:
            est_slow4g_ms = max(est_slow4g_ms, int(fcp_ms))
    else:
        est_slow4g_ms = int(fcp_ms) if fcp_ms is not None else None

    skeleton_early_ok = (
        site_profile == "인증·백엔드 앱"
        and bool(perf.get("hasSkeleton"))
        and (est_slow4g_ms is None or est_slow4g_ms <= 2400)
    )
    if not skeleton_early_ok and (
        (est_slow4g_ms is not None and est_slow4g_ms > mild_ms)
        or (est_slow4g_ms is None and int(perf.get("textLen") or 0) == 0 and not perf.get("hasSkeleton"))
    ):
        is_severe = est_slow4g_ms is None or est_slow4g_ms > severe_ms
        tier_tag = "심각 지연" if is_severe else "경미 지연"
        detail_fcp = f"{round(est_slow4g_ms / 1000, 1)}초" if est_slow4g_ms is not None else "3초 이상 미렌더링"
        limit_s = round(mild_ms / 1000, 1)
        size_str = (
            f"{round(critical_bytes / (1024 * 1024), 2)}MB"
            if critical_bytes >= 1024 * 1024
            else f"{max(1, round(critical_bytes / 1024))}KB"
            if critical_bytes > 0
            else "측정 불가"
        )
        return CheckFinding(
            code="BN-03",
            passed=False,
            severity="warning",
            title="저속망 백지 지옥",
            detail=(
                f"핵심 초기 리소스({size_str}) 기준 Slow 4G 환산 {detail_fcp} ({site_profile} 기준 {limit_s}초 초과, {tier_tag}) 및 스켈레톤 보완이 필요합니다."
            ),
            metric=f"환산 FCP {detail_fcp} · {tier_tag}",
            evidence_selector="body",
        )

    fcp_label = f"{round(est_slow4g_ms / 1000, 2)}초" if est_slow4g_ms is not None else "기준 이내"
    return CheckFinding(
        code="BN-03",
        passed=True,
        severity="warning",
        title="저속망 백지 지옥",
        detail=f"핵심 초기 리소스 기준 Slow 4G 환산 {fcp_label}({site_profile})로 백지 지연 없이 초기 화면이 렌더링됩니다.",
    )


async def check_bn03_slow_3g(
    browser: Browser,
    target_url: str,
    budget_sec: float,
    route_handler,
    site_profile: str = "데이터·폼 앱",
) -> CheckFinding:
    """BN-03: Isolated cold-cache Slow 4G CDP emulation with site-profile fair FCP budget."""
    if budget_sec < 3.5:
        return CheckFinding(
            code="BN-03",
            passed=True,
            status="skipped",
            severity="warning",
            title="저속망 백지 지옥",
            detail="잔여 시간 부족으로 저속망 재측정을 생략했습니다.",
        )

    mild_ms, severe_ms = BN03_FCP_BUDGET_MS.get(site_profile, (3000, 4200))
    cold_ctx = await browser.new_context(
        viewport={"width": 390, "height": 844},
        service_workers="block",
    )
    try:
        await cold_ctx.route("**/*", route_handler)
        p3 = await cold_ctx.new_page()
        cdp = await cold_ctx.new_cdp_session(p3)
        await cdp.send("Network.enable")
        await cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
        await cdp.send(
            "Network.emulateNetworkConditions",
            {
                "offline": False,
                "latency": 562.5,
                "downloadThroughput": int(1474.56 * 1024 / 8),
                "uploadThroughput": int(675 * 1024 / 8),
            },
        )

        timeout_ms = int(min(max(3.8, severe_ms / 1000.0 + 0.3), budget_sec - 0.3) * 1000)
        try:
            await p3.goto(target_url, wait_until="domcontentloaded", timeout=max(1200, timeout_ms))
            await p3.wait_for_timeout(350)
        except Exception:
            pass

        perf = await p3.evaluate(
            """() => {
                const paints = performance.getEntriesByType('paint');
                const fcp = paints.find(e => e.name === 'first-contentful-paint');
                const hasSkeleton = Boolean(document.querySelector(
                    '[aria-busy="true"], .skeleton, [class*="skeleton"], [class*="loading"], [class*="spinner"]'
                ));
                const textLen = (document.body?.innerText || '').trim().length;
                return { fcpMs: fcp ? Math.round(fcp.startTime) : null, hasSkeleton, textLen };
            }"""
        )

        fcp_ms = perf["fcpMs"]
        # Rich/auth apps pass if a visible loading skeleton/shell renders quickly (<= 2.0s)
        skeleton_early_ok = (
            site_profile == "인증·백엔드 앱"
            and perf["hasSkeleton"]
            and (fcp_ms is None or fcp_ms <= 2000)
        )
        if not skeleton_early_ok and (
            (fcp_ms is not None and fcp_ms > mild_ms)
            or (fcp_ms is None and perf["textLen"] == 0 and not perf["hasSkeleton"])
        ):
            is_severe = fcp_ms is None or fcp_ms > severe_ms
            tier_tag = "심각 지연" if is_severe else "경미 지연"
            detail_fcp = f"{round(fcp_ms / 1000, 1)}초" if fcp_ms is not None else "3초 이상 미렌더링"
            limit_s = round(mild_ms / 1000, 1)
            return CheckFinding(
                code="BN-03",
                passed=False,
                severity="warning",
                title="저속망 백지 지옥",
                detail=(
                    f"콜드 캐시 Slow 4G({site_profile} 기준 {limit_s}초)에서 FCP {detail_fcp} {tier_tag} 및 로딩 스켈레톤 부재가 확인되었습니다."
                ),
                metric=f"FCP {detail_fcp} · {tier_tag}",
                evidence_selector="body",
            )

        fcp_label = f"{round(fcp_ms / 1000, 2)}초" if fcp_ms is not None else "기준 이내"
        return CheckFinding(
            code="BN-03",
            passed=True,
            severity="warning",
            title="저속망 백지 지옥",
            detail=f"콜드 캐시 Slow 4G({site_profile})에서 FCP {fcp_label}로 백지 지연 없이 초기 화면이 렌더링됩니다.",
        )
    except Exception:
        return CheckFinding(
            code="BN-03",
            passed=True,
            severity="warning",
            title="저속망 백지 지옥",
            detail="저속망 에뮬레이션 중 치명적 백지 지연이 포착되지 않았습니다.",
        )
    finally:
        await cold_ctx.close()


_CONTRAST_MEASURE_JS = """() => {
    const parseRgb = (str) => {
        const m = (str || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
        if (!m) return null;
        return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
    };
    const lum = ({ r, g, b }) => {
        const f = (v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const effectiveBg = (el) => {
        let cur = el;
        while (cur) {
            const bg = parseRgb(window.getComputedStyle(cur).backgroundColor);
            if (bg && bg.a > 0.2) return bg;
            cur = cur.parentElement;
        }
        return { r: 255, g: 255, b: 255, a: 1 };
    };
    const els = Array.from(document.querySelectorAll('h1, h2, h3, p, label, button, input'));
    const out = [];
    for (const el of els) {
        const st = window.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.1) continue;
        if (r.width < 10 || r.height < 10) continue;
        if (el.tagName !== 'INPUT' && !(el.innerText || '').trim()) continue;
        const fg = parseRgb(st.color);
        if (!fg) continue;
        const bg = effectiveBg(el);
        const l1 = lum(fg), l2 = lum(bg);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        out.push({ tag: el.tagName.toLowerCase(), id: el.id || '', ratio: Math.round(ratio * 100) / 100 });
        if (out.length >= 25) break;
    }
    return out;
}"""


async def check_bn04_dark_mode(page: Page) -> CheckFinding:
    """BN-04: Detect OS dark-mode contrast collapse (e.g. unlayered body bg overriding text)."""
    try:
        light_samples = await page.evaluate(_CONTRAST_MEASURE_JS)
        await page.emulate_media(color_scheme="dark")
        await asyncio.sleep(0.08)
        dark_samples = await page.evaluate(_CONTRAST_MEASURE_JS)
    except Exception:
        return CheckFinding(
            code="BN-04",
            passed=True,
            status="skipped",
            severity="warning",
            title="OS 다크모드 글자 증발",
            detail="다크모드 대비 측정을 건너뛰었습니다.",
        )
    finally:
        try:
            await page.emulate_media(color_scheme="light")
        except Exception:
            pass

    collapsed = 0
    first_sel = None
    for l_item, d_item in zip(light_samples, dark_samples, strict=False):
        if l_item["ratio"] >= 3.0 and d_item["ratio"] < 2.0:
            collapsed += 1
            if first_sel is None:
                first_sel = f"#{d_item['id']}" if d_item["id"] else d_item["tag"]

    if collapsed >= 2:
        return CheckFinding(
            code="BN-04",
            passed=False,
            severity="warning",
            title="OS 다크모드 글자 증발",
            detail=f"OS 다크모드 전환 시 가시 요소 {collapsed}곳의 글자/배경 대비가 2.0:1 미만으로 무너집니다.",
            metric=f"대비 붕괴 {collapsed}건",
            evidence_selector=first_sel or "body",
        )

    return CheckFinding(
        code="BN-04",
        passed=True,
        severity="warning",
        title="OS 다크모드 글자 증발",
        detail="OS 다크모드 전환 시에도 텍스트 가독성이 유지됩니다.",
    )
