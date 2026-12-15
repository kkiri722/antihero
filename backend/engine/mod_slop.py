from playwright.async_api import Page

from backend.models import CheckFinding


async def run_slop_checks(page: Page) -> tuple[list[CheckFinding], int]:
    """Run SL-01, SL-02, SL-03 and return (findings, total_slop_score 0..100)."""
    metrics = await page.evaluate(
        """() => {
            const els = Array.from(document.querySelectorAll('body *')).slice(0, 600);
            const vw = window.innerWidth;
            let cardCandidates = 0;
            let overRounded = 0;
            let deepNestedCards = 0;
            let emojiPills = 0;
            let purpleGradients = 0;
            let koTotal = 0;
            let koMissingKeepAll = 0;
            let numTotal = 0;
            let numMissingTabular = 0;

            const nonCardTags = new Set(['BODY', 'HTML', 'BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'NAV', 'HEADER', 'FOOTER', 'MAIN']);
            const isCardLike = (el, st, r) => {
                if (nonCardTags.has(el.tagName)) return false;
                if (r.width > vw * 0.90) return false;
                const hasBorder = parseFloat(st.borderTopWidth) > 0;
                const hasBg = st.backgroundColor && st.backgroundColor !== 'rgba(0, 0, 0, 0)' && st.backgroundColor !== 'transparent';
                return (hasBorder || hasBg) && r.width >= 100 && r.height >= 40;
            };

            const hasPurpleGradient = (bgImg) => {
                if (!/gradient/i.test(bgImg)) return false;
                // Legacy rgb()/rgba() check
                for (const m of bgImg.matchAll(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/g)) {
                    const r = +m[1], g = +m[2], b = +m[3];
                    if (b > 140 && b > g + 30 && r >= 60) return true;
                }
                // Tailwind v4 / modern CSS oklch(L C H) check: indigo/violet/purple hue 250..315deg
                for (const m of bgImg.matchAll(/oklch\\(([\\d.%]+)\\s+([\\d.]+)\\s+([\\d.]+)/gi)) {
                    const c = parseFloat(m[2]);
                    const h = parseFloat(m[3]);
                    if (c >= 0.08 && h >= 250 && h <= 315) return true;
                }
                return false;
            };

            for (const el of els) {
                const st = window.getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden') continue;
                const rect = el.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) continue;

                // SL-01: >=20px radius cards & >=3 nested visual cards
                if (isCardLike(el, st, rect)) {
                    cardCandidates++;
                    const rad = parseFloat(st.borderTopLeftRadius || '0');
                    if (rad >= 20) overRounded++;

                    let depth = 0;
                    let p = el.parentElement;
                    while (p && p.tagName !== 'BODY') {
                        const pst = window.getComputedStyle(p);
                        if (isCardLike(p, pst, p.getBoundingClientRect())) depth++;
                        p = p.parentElement;
                    }
                    if (depth >= 2) deepNestedCards++;
                }

                // SL-02: emoji pills & purple/indigo gradients (including text gradients)
                const directText = Array.from(el.childNodes)
                    .filter(n => n.nodeType === 3)
                    .map(n => n.textContent || '')
                    .join('');
                if (/[✨🚀⚡🔥]/.test(directText) && rect.height <= 48 && rect.width <= 320) {
                    emojiPills++;
                }
                if (hasPurpleGradient(st.backgroundImage || '')) {
                    purpleGradients++;
                }

                // SL-03: multi-word Korean sentences missing keep-all & tabular KPIs/currency/tables
                const trimmed = directText.trim();
                const isSentenceEl = /^(H[1-6]|P|LI|DD|BLOCKQUOTE)$/.test(el.tagName);
                if (
                    isSentenceEl &&
                    /[가-힣]/.test(trimmed) &&
                    trimmed.length >= 12 &&
                    /\\s/.test(trimmed) &&
                    st.whiteSpace !== 'nowrap'
                ) {
                    koTotal++;
                    if (st.wordBreak !== 'keep-all') koMissingKeepAll++;
                }

                const isTableCell = el.tagName === 'TD' || el.tagName === 'TH';
                const hasUnitOrCurrency = /(원|\\$|₩|%|GB|MB|KB|회|건|ms)/.test(trimmed);
                const isNumericToken = /^[+\\-]?[\\d,.]+(%|GB|MB|KB|원|회|건|ms)?$/i.test(trimmed) && trimmed.length <= 16;
                const isStandaloneYearOrStep = /^(19|20)\\d{2}$/.test(trimmed) || /^\\d$/.test(trimmed);
                if (isNumericToken && !isStandaloneYearOrStep && (isTableCell || hasUnitOrCurrency)) {
                    numTotal++;
                    if (!st.fontVariantNumeric.includes('tabular-nums')) numMissingTabular++;
                }
            }

            return {
                cardCandidates, overRounded, deepNestedCards,
                emojiPills, purpleGradients,
                koTotal, koMissingKeepAll,
                numTotal, numMissingTabular,
            };
        }"""
    )

    # SL-01 score (0..34) [추정]
    round_ratio = (metrics["overRounded"] / metrics["cardCandidates"]) if metrics["cardCandidates"] else 0.0
    sl01_score = min(34, int(round_ratio * 18) + min(16, metrics["deepNestedCards"] * 6))
    sl01_passed = sl01_score < 12
    f1 = CheckFinding(
        code="SL-01",
        passed=sl01_passed,
        axis="slop",
        severity="info",
        title="과잉 굴곡 & 박스 중첩",
        detail=(
            f"20px 이상 둥근 카드 {metrics['overRounded']}/{metrics['cardCandidates']}개, "
            f"3중 이상 중첩 카드 {metrics['deepNestedCards']}건 감지."
        ),
        evidence_selector="[class*='rounded-2xl'], [class*='rounded-3xl']" if not sl01_passed else None,
    )

    # SL-02 score (0..33) — allow up to 1 standalone emoji badge (<= 9) [추정]
    sl02_score = min(33, metrics["emojiPills"] * 9 + metrics["purpleGradients"] * 12)
    sl02_passed = sl02_score <= 9
    f2 = CheckFinding(
        code="SL-02",
        passed=sl02_passed,
        axis="slop",
        severity="info",
        title="AI 클리셰 장식 밀도",
        detail=(
            f"✨·🚀 이모지 알약 배지 {metrics['emojiPills']}개, "
            f"보라·인디고 그라데이션(RGB/OKLCH) {metrics['purpleGradients']}건 감지."
        ),
        evidence_selector="[class*='gradient']" if metrics["purpleGradients"] else None,
    )

    # SL-03 score (0..33)
    ko_miss_ratio = (metrics["koMissingKeepAll"] / metrics["koTotal"]) if metrics["koTotal"] else 0.0
    num_miss_ratio = (metrics["numMissingTabular"] / metrics["numTotal"]) if metrics["numTotal"] else 0.0
    sl03_score = min(33, int(ko_miss_ratio * 20) + int(num_miss_ratio * 13))
    sl03_passed = sl03_score < 12
    f3 = CheckFinding(
        code="SL-03",
        passed=sl03_passed,
        axis="slop",
        severity="info",
        title="한글·숫자 타이포 누락",
        detail=(
            f"한글 문장 keep-all 미적용 {metrics['koMissingKeepAll']}/{metrics['koTotal']}건, "
            f"지표 숫자 tabular-nums 미적용 {metrics['numMissingTabular']}/{metrics['numTotal']}건."
        ),
        evidence_selector="h1, p" if not sl03_passed else None,
    )

    total_slop = min(100, sl01_score + sl02_score + sl03_score)
    return [f1, f2, f3], total_slop
