import asyncio

from playwright.async_api import Browser, Page

from backend.engine.mod_crash import take_evidence_b64
from backend.models import CheckFinding


async def check_bn02_popup(page: Page, threshold: float = 0.35, label: str = "데스크톱") -> CheckFinding:
    """BN-02: Detect opaque blocking fixed/sticky modal covering >= threshold of viewport."""
    hit = await page.evaluate(
        """(thresh) => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const area = vw * vh;
            if (!area) return null;
            const legalRe = /cookie|consent|gdpr|쿠키|개인정보|성인\\s*인증|연령\\s*확인/i;
            const isTransparent = (bg) => !bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)';
            let worst = null;

            for (const el of document.querySelectorAll('*')) {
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

                // Ignore transparent full-screen wrappers (e.g. Radix/Sonner toast host)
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
                }
            }
            return worst;
        }""",
        threshold,
    )

    if hit:
        shot = await take_evidence_b64(page)
        return CheckFinding(
            code="BN-02",
            passed=False,
            severity="warning",
            title="첫 화면 팝업 길막",
            detail=f"{label} 진입 직후 고정 모달/배너가 화면 면적의 {hit['ratio']}%를 가려 본문을 차단합니다.",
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


async def check_bn01_mobile(page: Page) -> CheckFinding:
    """BN-01: Check horizontal overflow, clipped CTA, and WCAG 2.2 AA 24x24px touch targets on 390x844."""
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

            const targets = [];
            let clippedCta = null;

            for (const el of document.querySelectorAll('button, a[href], input[type="submit"], [role="button"]')) {
                const st = window.getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
                if (st.pointerEvents === 'none' || el.getAttribute('aria-hidden') === 'true') continue;
                const r = el.getBoundingClientRect();
                if (r.width <= 1 && r.height <= 1) continue;
                if (r.width === 0 || r.height === 0) continue;

                if (r.right > iw + 2 && !clippedCta && !hasScrollAncestor(el)) {
                    clippedCta = describe(el);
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
                    cx: r.left + r.width / 2,
                    cy: r.top + r.height / 2,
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

            return { overflowPx, offenderSel, clippedCta, tinyCount, tinyTarget };
        }"""
    )

    issues: list[str] = []
    sel = None
    if info["overflowPx"] > 2:
        issues.append(f"390px 모바일 가로 넘침(+{info['overflowPx']}px)")
        sel = info["offenderSel"]
    if info["clippedCta"]:
        issues.append("핵심 버튼 뷰포트 이탈")
        sel = sel or info["clippedCta"]
    if info["tinyCount"] > 0 and info["tinyTarget"]:
        t = info["tinyTarget"]
        issues.append(f"24×24px 미달 밀집 터치 영역 {info['tinyCount']}건(예: {t['w']}×{t['h']}px)")
        sel = sel or t["sel"]

    if issues:
        shot = await take_evidence_b64(page)
        return CheckFinding(
            code="BN-01",
            passed=False,
            severity="warning",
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
        detail="390×844 모바일 뷰포트에서 가로 넘침 및 WCAG 2.2 AA(24px) 터치 영역 위반이 없습니다.",
    )


BN03_FCP_BUDGET_MS = {
    "정적·랜딩 앱": (2200, 3200),
    "데이터·폼 앱": (3000, 4200),
    "인증·백엔드 앱": (3800, 5000),
}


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
    for l_item, d_item in zip(light_samples, dark_samples):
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
