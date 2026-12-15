from playwright.async_api import Page

from backend.models import CheckFinding


async def run_slop_checks(page: Page) -> tuple[list[CheckFinding], int]:
    """Run SL-01, SL-02, SL-03 and return (findings, total_slop_score 0..100)."""
    metrics = await page.evaluate(
        """() => {
            const els = Array.from(document.querySelectorAll('body *')).slice(0, 600);
            let cardCandidates = 0;
            let overRounded = 0;
            let deepNestedCards = 0;
            let emojiPills = 0;
            let purpleGradients = 0;
            let koTotal = 0;
            let koMissingKeepAll = 0;
            let numTotal = 0;
            let numMissingTabular = 0;

            const isCardLike = (el, st) => {
                if (el.tagName === 'BODY' || el.tagName === 'HTML') return false;
                const hasBorder = parseFloat(st.borderTopWidth) > 0;
                const hasBg = st.backgroundColor && st.backgroundColor !== 'rgba(0, 0, 0, 0)' && st.backgroundColor !== 'transparent';
                const r = el.getBoundingClientRect();
                return (hasBorder || hasBg) && r.width >= 100 && r.height >= 40;
            };

            for (const el of els) {
                const st = window.getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden') continue;
                const rect = el.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) continue;

                // SL-01: >=16px radius & >=3 nested card containers
                if (isCardLike(el, st)) {
                    cardCandidates++;
                    const rad = parseFloat(st.borderTopLeftRadius || '0');
                    if (rad >= 16) overRounded++;

                    let depth = 0;
                    let p = el.parentElement;
                    while (p && p.tagName !== 'BODY') {
                        if (isCardLike(p, window.getComputedStyle(p))) depth++;
                        p = p.parentElement;
                    }
                    if (depth >= 2) deepNestedCards++;
                }

                // SL-02: emoji pills & purple/indigo gradients
                const directText = Array.from(el.childNodes)
                    .filter(n => n.nodeType === 3)
                    .map(n => n.textContent || '')
                    .join('');
                if (/[✨🚀⚡🔥]/.test(directText) && rect.height <= 48 && rect.width <= 320) {
                    emojiPills++;
                }
                const bgImg = st.backgroundImage || '';
                if (/gradient/i.test(bgImg)) {
                    // Check typical indigo/purple/violet RGB ranges in computed gradient string
                    const rgbMatches = [...bgImg.matchAll(/rgb\\((\\d+),\\s*(\\d+),\\s*(\\d+)/g)];
                    const hasPurple = rgbMatches.some(m => {
                        const r = +m[1], g = +m[2], b = +m[3];
                        return b > 140 && b > g + 30 && r >= 60;
                    });
                    if (hasPurple) purpleGradients++;
                }

                // SL-03: Korean word-break: keep-all & numeric tabular-nums
                if (/[가-힣]/.test(directText.trim())) {
                    koTotal++;
                    if (st.wordBreak !== 'keep-all') koMissingKeepAll++;
                }
                const trimmed = directText.trim();
                if (/^[+\\-]?[\\d,.]+(%|GB|MB|KB|회|건|초|s|ms)?$/i.test(trimmed) && trimmed.length <= 16) {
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

    # SL-01 score (0..34)
    round_ratio = (metrics["overRounded"] / metrics["cardCandidates"]) if metrics["cardCandidates"] else 0.0
    sl01_score = min(34, int(round_ratio * 22) + min(12, metrics["deepNestedCards"] * 6))
    sl01_passed = sl01_score < 12
    f1 = CheckFinding(
        code="SL-01",
        passed=sl01_passed,
        severity="info",
        title="과잉 굴곡 & 박스 중첩",
        detail=(
            f"16px 이상 둥근 박스 {metrics['overRounded']}/{metrics['cardCandidates']}개, "
            f"3중 이상 중첩 컨테이너 {metrics['deepNestedCards']}건 감지."
        ),
        evidence_selector="[class*='rounded-2xl'], [class*='rounded-3xl']" if not sl01_passed else None,
    )

    # SL-02 score (0..33)
    sl02_score = min(33, metrics["emojiPills"] * 9 + metrics["purpleGradients"] * 12)
    sl02_passed = sl02_score == 0
    f2 = CheckFinding(
        code="SL-02",
        passed=sl02_passed,
        severity="info",
        title="AI 클리셰 장식 밀도",
        detail=(
            f"✨·🚀 이모지 알약 배지 {metrics['emojiPills']}개, "
            f"보라·인디고 그라데이션 {metrics['purpleGradients']}건 감지."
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
        severity="info",
        title="한글·숫자 타이포 누락",
        detail=(
            f"한글 keep-all 미적용 {metrics['koMissingKeepAll']}/{metrics['koTotal']}건, "
            f"숫자 tabular-nums 미적용 {metrics['numMissingTabular']}/{metrics['numTotal']}건."
        ),
        evidence_selector="h1, p" if not sl03_passed else None,
    )

    total_slop = min(100, sl01_score + sl02_score + sl03_score)
    return [f1, f2, f3], total_slop
