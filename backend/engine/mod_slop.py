import re

from playwright.async_api import Page

from backend.models import CheckFinding


def extract_design_score(slop_findings: list[CheckFinding], slop_score: int) -> int:
    """Extract 0..10 Design & Originality score from SL-05 metric or slop_score fallback."""
    for f in slop_findings or []:
        if f.code == "SL-05" and f.metric:
            m = re.search(r"(\d+)\s*/\s*10", f.metric)
            if m:
                return max(0, min(10, int(m.group(1))))
    return max(0, min(10, round(10 - max(0, min(100, slop_score)) / 10)))


async def run_slop_checks(page: Page) -> tuple[list[CheckFinding], int]:
    """Run SL-01..05 Design & Originality v2 checks and return (findings, slop_score 0..100)."""
    metrics = await page.evaluate(
        """() => {
            const els = Array.from(document.querySelectorAll('body *')).slice(0, 650);
            const vw = window.innerWidth;
            let cardCandidates = 0;
            let overRounded = 0;
            let deepNestedCards = 0;
            let emojiCount = 0;
            let purpleGradients = 0;
            let koTotal = 0;
            let koMissingKeepAll = 0;
            let numTotal = 0;
            let numMissingTabular = 0;
            let jargonHits = 0;
            let uselessSubtitles = 0;
            let clicheHits = 0;
            let uniformFeatureGrids = 0;
            let centeredHero = false;

            let customFolderTabs = false;
            let customArtworkCount = 0;
            let interactiveCanvasOrAudio = 0;
            let customKeyframes = 0;
            let cssVarCount = 0;
            const fontFamilies = new Set();
            let h1Size = 0;
            let bodySize = parseFloat(window.getComputedStyle(document.body).fontSize || '16') || 16;

            const emojiRe = /[\\u{1F300}-\\u{1FAFF}\\u2600-\\u27BF]/gu;
            const jargonRe = /(?:API\\s*(?:연결|연동|CONNECTED)|ENGINE\\s*:|LLM\\s*POWERED|SYSTEM\\s*READY|AI\\s*분석\\s*엔진|실시간\\s*(?:연동|동기화)|BETA\\s*v\\d|\\b(?:ONLINE|ACTIVE)\\b)/i;
            const subtitleRe = /^(?:\\[[^\\]]{2,30}\\]|\\d{2}\\s*[\\/|·]\\s*.+|STEP\\s*\\d{1,2}|WHY\\s+CHOOSE\\s+US|OUR\\s+MISSION|KEY\\s+FEATURES|HOW\\s+IT\\s+WORKS|SYSTEM_[A-Z0-9_]+)$/i;
            const clicheRe = /(?:올인원|혁신하는|차세대|10배\\s*빠르게|지금\\s*무료로\\s*시작|\\bEmpower\\b|\\bRevolutionize\\b|\\bAll-in-one\\b|\\bNext-gen\\b)/i;
            const genericSysFontRe = /^(?:-apple-system|BlinkMacSystemFont|Segoe UI|Roboto|Arial|Helvetica|sans-serif|serif|monospace|system-ui|Apple SD Gothic Neo|Malgun Gothic)$/i;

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
                for (const m of bgImg.matchAll(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/g)) {
                    const r = +m[1], g = +m[2], b = +m[3];
                    if (b > 140 && b > g + 30 && r >= 60) return true;
                }
                for (const m of bgImg.matchAll(/oklch\\(([\\d.%]+)\\s+([\\d.]+)\\s+([\\d.]+)/gi)) {
                    const c = parseFloat(m[2]);
                    const h = parseFloat(m[3]);
                    if (c >= 0.08 && h >= 250 && h <= 315) return true;
                }
                return false;
            };

            const seenCliche = new Set();
            const animNames = new Set();

            for (const el of els) {
                const st = window.getComputedStyle(el);
                if (st.display === 'none' || st.visibility === 'hidden') continue;
                const rect = el.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) continue;

                const primaryFont = (st.fontFamily || '').split(',')[0].replace(/['"]/g, '').trim();
                if (primaryFont && !genericSysFontRe.test(primaryFont)) {
                    fontFamilies.add(primaryFont);
                }
                if (el.tagName === 'H1' && h1Size === 0) {
                    h1Size = parseFloat(st.fontSize || '0') || 0;
                    if (st.textAlign === 'center' && rect.top < window.innerHeight) {
                        centeredHero = true;
                    }
                }
                if (st.animationName && st.animationName !== 'none') {
                    animNames.add(st.animationName);
                }

                // Grid feature cards (3-4 equal rounded cards in a grid)
                if (st.display === 'grid' && el.children.length >= 3 && el.children.length <= 6) {
                    const roundedKids = Array.from(el.children).filter((ch) => {
                        const cst = window.getComputedStyle(ch);
                        return parseFloat(cst.borderTopLeftRadius || '0') >= 16;
                    });
                    if (roundedKids.length >= 3) uniformFeatureGrids++;
                }

                // Folder / tab UI metaphor & custom craft signals
                if (el.getAttribute('role') === 'tablist') {
                    customFolderTabs = true;
                } else if (/tab|folder|drawer|pill-tab/i.test((el.className || '').toString())) {
                    const tl = parseFloat(st.borderTopLeftRadius || '0');
                    const bl = parseFloat(st.borderBottomLeftRadius || '0');
                    if (tl >= 6 && bl <= 2) customFolderTabs = true;
                }
                if (st.clipPath && st.clipPath !== 'none') {
                    customFolderTabs = true;
                }
                const tag = (el.tagName || '').toUpperCase();
                if ((tag === 'SVG' || tag === 'IMG') && rect.width >= 40 && rect.height >= 40) {
                    if (tag === 'SVG' && el.querySelectorAll('path, g, circle, polygon, rect').length >= 8) {
                        customArtworkCount++;
                    } else if (tag === 'IMG' && /mascot|logo|hero|brand|illust/i.test((el.alt || '') + ' ' + (el.src || ''))) {
                        customArtworkCount++;
                    }
                }
                if (el.tagName === 'CANVAS' || el.tagName === 'AUDIO' || el.tagName === 'VIDEO') {
                    interactiveCanvasOrAudio++;
                }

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

                const directText = Array.from(el.childNodes)
                    .filter(n => n.nodeType === 3)
                    .map(n => n.textContent || '')
                    .join('');
                const trimmed = directText.trim();

                if (trimmed && /^(H[1-6]|BUTTON|A|SPAN|P|DIV|LI)$/.test(el.tagName)) {
                    const em = trimmed.match(emojiRe);
                    if (em) emojiCount += em.length;
                }
                if (hasPurpleGradient(st.backgroundImage || '')) {
                    purpleGradients++;
                }

                // SL-04: AI API jargon, decorative subtitles & cliche copy
                if (trimmed && trimmed.length <= 64) {
                    if (rect.height <= 42 && jargonRe.test(trimmed)) {
                        jargonHits++;
                    }
                    if (/^(SPAN|DIV|P|H[3-6]|LABEL)$/.test(el.tagName) && subtitleRe.test(trimmed)) {
                        uselessSubtitles++;
                    }
                }
                if (trimmed) {
                    const cm = trimmed.match(clicheRe);
                    if (cm) seenCliche.add(cm[0].toLowerCase());
                }

                // SL-03: multi-word Korean sentences missing keep-all & tabular KPIs/currency/tables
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
                const hasUnitOrCurrency = /(원|\\$|₩|%|GB|MB|KB|회|건|ms|점)/.test(trimmed);
                const isNumericToken = /^[+\\-]?[\\d,.]+(%|GB|MB|KB|원|회|건|ms|점)?$/i.test(trimmed) && trimmed.length <= 16;
                const isStandaloneYearOrStep = /^(19|20)\\d{2}$/.test(trimmed) || /^\\d$/.test(trimmed);
                if (isNumericToken && !isStandaloneYearOrStep && (isTableCell || hasUnitOrCurrency)) {
                    numTotal++;
                    if (!st.fontVariantNumeric.includes('tabular-nums')) numMissingTabular++;
                }
            }

            try {
                for (const sheet of Array.from(document.styleSheets || [])) {
                    let rules;
                    try { rules = sheet.cssRules; } catch { continue; }
                    for (const rule of Array.from(rules || [])) {
                        if (rule.type === CSSRule.KEYFRAMES_RULE) customKeyframes++;
                        if (rule.selectorText === ':root' && rule.style) {
                            for (const prop of Array.from(rule.style)) {
                                if (prop.startsWith('--')) cssVarCount++;
                            }
                        }
                    }
                }
            } catch {}

            const hasFavicon = !!document.querySelector('link[rel*="icon"][href]');

            return {
                cardCandidates, overRounded, deepNestedCards,
                emojiCount, purpleGradients, uniformFeatureGrids, centeredHero,
                jargonHits, uselessSubtitles, clicheHits: seenCliche.size,
                koTotal, koMissingKeepAll, numTotal, numMissingTabular,
                customFolderTabs, customArtworkCount, interactiveCanvasOrAudio,
                customKeyframes: Math.max(customKeyframes, animNames.size),
                cssVarCount, fontCount: fontFamilies.size,
                h1Ratio: bodySize > 0 ? Math.round((h1Size / bodySize) * 100) / 100 : 0,
                hasFavicon,
            };
        }"""
    )

    # Penalties from base 6 (max -6)
    penalty = 0.0

    # 1. Cookie-cutter AI layout combo (need 2+ co-occurring traits so modern minimal UI isn't punished)
    round_ratio = (metrics["overRounded"] / metrics["cardCandidates"]) if metrics["cardCandidates"] else 0.0
    combo_signals = 0
    if metrics["centeredHero"] and metrics["uniformFeatureGrids"] >= 1:
        combo_signals += 1
    if metrics["purpleGradients"] >= 1:
        combo_signals += 1
    if round_ratio >= 0.45:
        combo_signals += 1
    if metrics["deepNestedCards"] >= 2:
        combo_signals += 1

    if combo_signals >= 3:
        penalty += 2.0
    elif combo_signals >= 2:
        penalty += 1.0

    sl01_passed = combo_signals < 2 and metrics["deepNestedCards"] < 2
    f1 = CheckFinding(
        code="SL-01",
        passed=sl01_passed,
        axis="slop",
        severity="info",
        title="과잉 굴곡 & 찍어낸 레이아웃",
        detail=(
            f"둥근 카드 {metrics['overRounded']}/{metrics['cardCandidates']}개, "
            f"3중 중첩 {metrics['deepNestedCards']}건, 균일 카드 그리드 {metrics['uniformFeatureGrids']}개 감지."
        ),
        evidence_selector="[class*='rounded-2xl'], [class*='rounded-3xl']" if not sl01_passed else None,
    )

    # 2. Emoji spam + purple gradient flood
    emoji_cnt = metrics["emojiCount"]
    if emoji_cnt >= 10:
        penalty += 2.0
    elif emoji_cnt >= 5:
        penalty += 1.0

    sl02_passed = emoji_cnt < 5 and metrics["purpleGradients"] == 0
    f2 = CheckFinding(
        code="SL-02",
        passed=sl02_passed,
        axis="slop",
        severity="info",
        title="이모지 도배 & AI 그라데이션",
        detail=f"장식 이모지 {emoji_cnt}개, 보라/인디고 그라데이션 {metrics['purpleGradients']}건 감지.",
        evidence_selector="[class*='gradient']" if metrics["purpleGradients"] else None,
    )

    # 3. Typography polish
    ko_miss_ratio = (metrics["koMissingKeepAll"] / metrics["koTotal"]) if metrics["koTotal"] else 0.0
    num_miss_ratio = (metrics["numMissingTabular"] / metrics["numTotal"]) if metrics["numTotal"] else 0.0
    typo_bad = (metrics["koTotal"] >= 2 and ko_miss_ratio >= 0.7) or (
        metrics["numTotal"] >= 2 and num_miss_ratio >= 0.6
    )
    if typo_bad:
        penalty += 1.0

    f3 = CheckFinding(
        code="SL-03",
        passed=not typo_bad,
        axis="slop",
        severity="info",
        title="한글·숫자 타이포 마감",
        detail=(
            f"한글 keep-all 미적용 {metrics['koMissingKeepAll']}/{metrics['koTotal']}건, "
            f"tabular-nums 미적용 {metrics['numMissingTabular']}/{metrics['numTotal']}건."
        ),
        evidence_selector="h1, p" if typo_bad else None,
    )

    # 4. AI internal/API jargon, useless decorative subtitles & cliche copy
    clutter_total = metrics["jargonHits"] + metrics["uselessSubtitles"] + metrics["clicheHits"]
    jargon_pen = 0.0
    if clutter_total >= 4 or (metrics["jargonHits"] + metrics["uselessSubtitles"]) >= 3:
        jargon_pen = 2.0
    elif (metrics["jargonHits"] + metrics["uselessSubtitles"]) >= 2 or metrics["clicheHits"] >= 3 or clutter_total >= 2:
        jargon_pen = 1.0
    penalty += jargon_pen

    f4 = CheckFinding(
        code="SL-04",
        passed=jargon_pen == 0.0,
        axis="slop",
        severity="info",
        title="AI 복붙 문구 · 쓸데없는 부제/API 배지",
        detail=(
            f"API/시스템 상태 배지 {metrics['jargonHits']}건 · "
            f"장식용 부제/번호 라벨 {metrics['uselessSubtitles']}건 · "
            f"상투적 AI 카피 {metrics['clicheHits']}종 감지."
        ),
        metric=f"신호 {clutter_total}건" if jargon_pen > 0 else None,
    )

    # Bonuses (max +4.0)
    bonus = 0.0
    craft_signals = 0
    craft_notes: list[str] = []
    if metrics["customFolderTabs"]:
        craft_signals += 1
        craft_notes.append("폴더/탭형 고유 UI")
    if metrics["customArtworkCount"] >= 1:
        craft_signals += 1
        craft_notes.append("커스텀 일러스트/아트워크")
    if metrics["interactiveCanvasOrAudio"] >= 1 or metrics["customKeyframes"] >= 2:
        craft_signals += 1
        craft_notes.append("커스텀 인터랙션/모션")

    if craft_signals >= 2:
        bonus += 2.0
    elif craft_signals == 1:
        bonus += 1.0

    system_pts = 0.0
    if metrics["cssVarCount"] >= 8:
        system_pts += 0.5
        craft_notes.append("CSS 토큰 시스템")
    if metrics["fontCount"] >= 2:
        system_pts += 0.5
        craft_notes.append("의도된 폰트 페어링")
    if metrics["purpleGradients"] == 0 and metrics["h1Ratio"] >= 1.8:
        system_pts += 0.5
    bonus += min(1.5, system_pts)

    if not typo_bad and (metrics["koTotal"] == 0 or ko_miss_ratio <= 0.2) and metrics["hasFavicon"]:
        bonus += 0.5
        craft_notes.append("한글·파비콘 마감")

    if penalty == 0.0 and metrics["purpleGradients"] == 0 and metrics["emojiCount"] <= 2:
        bonus += 1.0
        craft_notes.append("절제된 미니멀 마감")

    design_score = max(0, min(10, round(6.0 - min(6.0, penalty) + min(4.0, bonus))))
    total_slop = max(0, min(100, (10 - design_score) * 10))

    f5 = CheckFinding(
        code="SL-05",
        passed=design_score >= 6,
        axis="slop",
        severity="info",
        title="디자인 개성 & 트렌디 완성도",
        detail=(
            f"고유 개성·완성도 점수 {design_score}/10점"
            + (f" ({', '.join(craft_notes[:4])})" if craft_notes else " (특이 가산 요소 미감지)")
        ),
        metric=f"{design_score}/10점",
    )

    return [f1, f2, f3, f4, f5], total_slop
