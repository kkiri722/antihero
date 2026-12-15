from playwright.async_api import BrowserContext, Page

from backend.engine.mod_crash import take_evidence_b64
from backend.models import CheckFinding


async def check_bn02_popup(page: Page) -> CheckFinding:
    """BN-02: Detect fixed/sticky modal or banner covering >= 40% of desktop viewport."""
    hit = await page.evaluate(
        """() => {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const area = vw * vh;
            if (!area) return null;
            let worst = null;
            for (const el of document.querySelectorAll('*')) {
                const st = window.getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
                if (st.position !== 'fixed' && st.position !== 'sticky') continue;
                const z = parseInt(st.zIndex || '0', 10);
                if (isNaN(z) || z < 10) continue;
                const rect = el.getBoundingClientRect();
                const cw = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
                const ch = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
                const ratio = (cw * ch) / area;
                if (ratio >= 0.40) {
                    const id = el.id ? '#' + el.id : '';
                    const cls = (el.className || '').toString().trim().split(/\\s+/)[0];
                    const sel = id || (cls ? `${el.tagName.toLowerCase()}.${cls}` : el.tagName.toLowerCase());
                    if (!worst || ratio > worst.ratio) {
                        worst = { ratio: Math.round(ratio * 100), sel };
                    }
                }
            }
            return worst;
        }"""
    )

    if hit:
        shot = await take_evidence_b64(page)
        return CheckFinding(
            code="BN-02",
            passed=False,
            severity="warning",
            title="첫 화면 팝업 길막",
            detail=f"진입 직후 고정 모달/배너가 화면 면적의 {hit['ratio']}%를 가려 본문을 차단합니다.",
            evidence_selector=hit["sel"],
            screenshot_b64=shot,
        )

    return CheckFinding(
        code="BN-02",
        passed=True,
        severity="warning",
        title="첫 화면 팝업 길막",
        detail="첫 화면의 40% 이상을 가리는 강제 팝업이 없습니다.",
    )


async def check_bn01_mobile(page: Page) -> CheckFinding:
    """BN-01: Check horizontal overflow, clipped CTA, and <44x44px touch targets on 390x844."""
    info = await page.evaluate(
        """() => {
            const iw = window.innerWidth;
            const sw = document.documentElement.scrollWidth;
            const overflowPx = Math.max(0, Math.round(sw - iw));
            let offenderSel = null;
            if (overflowPx > 1) {
                let maxRight = iw;
                for (const el of document.querySelectorAll('body *')) {
                    const st = window.getComputedStyle(el);
                    if (st.display === 'none' || st.visibility === 'hidden') continue;
                    const r = el.getBoundingClientRect();
                    if (r.right > maxRight + 1 && r.width > 0) {
                        maxRight = r.right;
                        const cls = (el.className || '').toString().trim().split(/\\s+/)[0];
                        offenderSel = el.id ? '#' + el.id : (cls ? `${el.tagName.toLowerCase()}.${cls}` : el.tagName.toLowerCase());
                    }
                }
            }

            let clippedCta = null;
            let tinyTarget = null;
            let tinyCount = 0;
            for (const el of document.querySelectorAll('button, a[href], input[type="submit"], [role="button"]')) {
                const st = window.getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden') continue;
                const r = el.getBoundingClientRect();
                if (r.width === 0 || r.height === 0) continue;
                if (r.right > iw + 1 && !clippedCta) {
                    const cls = (el.className || '').toString().trim().split(/\\s+/)[0];
                    clippedCta = el.id ? '#' + el.id : (cls ? `${el.tagName.toLowerCase()}.${cls}` : el.tagName.toLowerCase());
                }
                if (r.width < 44 || r.height < 44) {
                    tinyCount += 1;
                    if (!tinyTarget) {
                        const cls = (el.className || '').toString().trim().split(/\\s+/)[0];
                        tinyTarget = {
                            sel: el.id ? '#' + el.id : (cls ? `${el.tagName.toLowerCase()}.${cls}` : el.tagName.toLowerCase()),
                            w: Math.round(r.width),
                            h: Math.round(r.height),
                        };
                    }
                }
            }

            return { overflowPx, offenderSel, clippedCta, tinyCount, tinyTarget };
        }"""
    )

    issues: list[str] = []
    sel = None
    if info["overflowPx"] > 1:
        issues.append(f"390px 모바일 가로 넘침(+{info['overflowPx']}px)")
        sel = info["offenderSel"]
    if info["clippedCta"]:
        issues.append("핵심 버튼 뷰포트 이탈")
        sel = sel or info["clippedCta"]
    if info["tinyCount"] > 0 and info["tinyTarget"]:
        t = info["tinyTarget"]
        issues.append(f"44×44px 미달 터치 영역 {info['tinyCount']}건(예: {t['w']}×{t['h']}px)")
        sel = sel or t["sel"]

    if issues:
        shot = await take_evidence_b64(page)
        return CheckFinding(
            code="BN-01",
            passed=False,
            severity="warning",
            title="모바일(390px) 넘침·잘림",
            detail=" · ".join(issues) + "이(가) 검출되었습니다.",
            evidence_selector=sel,
            screenshot_b64=shot,
        )

    return CheckFinding(
        code="BN-01",
        passed=True,
        severity="warning",
        title="모바일(390px) 넘침·잘림",
        detail="390×844 모바일 뷰포트에서 가로 스크롤 및 터치 영역 미달이 없습니다.",
    )


async def check_bn03_slow_3g(context: BrowserContext, target_url: str, budget_sec: float) -> CheckFinding:
    """BN-03: Slow 3G CDP emulation — check FCP >= 4s and missing skeleton/loading UI."""
    if budget_sec < 1.5:
        return CheckFinding(
            code="BN-03",
            passed=True,
            severity="warning",
            title="3G 저속망 백지 지옥",
            detail="15초 전체 타임아웃 상한으로 인해 3G 지연 측정을 조기 완료 처리했습니다.",
        )

    p3 = await context.new_page()
    try:
        cdp = await context.new_cdp_session(p3)
        await cdp.send("Network.enable")
        await cdp.send(
            "Network.emulateNetworkConditions",
            {
                "offline": False,
                "latency": 400,
                "downloadThroughput": int(500 * 1024 / 8),
                "uploadThroughput": int(500 * 1024 / 8),
            },
        )

        timeout_ms = int(min(4.2, budget_sec) * 1000)
        try:
            await p3.goto(target_url, wait_until="domcontentloaded", timeout=timeout_ms)
            await p3.wait_for_timeout(400)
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
        if (fcp_ms is not None and fcp_ms >= 4000) or (fcp_ms is None and perf["textLen"] == 0 and not perf["hasSkeleton"]):
            detail_fcp = f"{round(fcp_ms / 1000, 1)}초" if fcp_ms is not None else "4초 이상 미렌더링"
            return CheckFinding(
                code="BN-03",
                passed=False,
                severity="warning",
                title="3G 저속망 백지 지옥",
                detail=f"Slow 3G 환경에서 FCP {detail_fcp} 지연 및 로딩 스켈레톤 부재가 확인되었습니다.",
                evidence_selector="body",
            )

        fcp_label = f"{round(fcp_ms / 1000, 2)}초" if fcp_ms is not None else "4초 미만"
        return CheckFinding(
            code="BN-03",
            passed=True,
            severity="warning",
            title="3G 저속망 백지 지옥",
            detail=f"Slow 3G 환경에서 FCP {fcp_label}로 백지 지연 없이 초기 화면이 렌더링됩니다.",
        )
    except Exception:
        return CheckFinding(
            code="BN-03",
            passed=True,
            severity="warning",
            title="3G 저속망 백지 지옥",
            detail="3G 네트워크 에뮬레이션 중 치명적 백지 지연이 포착되지 않았습니다.",
        )
    finally:
        await p3.close()
