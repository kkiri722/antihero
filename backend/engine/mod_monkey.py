import asyncio
import zlib
from pathlib import Path
from typing import Optional

from playwright.async_api import Page

_VENDOR_JS_PATH = Path(__file__).resolve().parent / "vendor" / "gremlins.min.js"
_GREMLINS_JS_CACHE: Optional[str] = None


_BENIGN_MONKEY_ERROR_MARKERS = (
    "resizeobserver loop",
    "script error.",
    "aborterror",
    "play() request was interrupted",
    "googletagmanager",
    "google-analytics",
    "clarity.ms",
    "channel.io",
    "intercom",
    "crisp.chat",
    "posthog",
    "hotjar",
    "facebook.net",
    "doubleclick",
)


def is_benign_monkey_error(msg: str) -> bool:
    """Filter ResizeObserver, AbortError, and third-party analytics noise during monkey testing."""
    low = (msg or "").lower()
    if not low:
        return True
    return any(tok in low for tok in _BENIGN_MONKEY_ERROR_MARKERS)


def _load_gremlins_bundle() -> str:
    global _GREMLINS_JS_CACHE
    if _GREMLINS_JS_CACHE is None:
        if _VENDOR_JS_PATH.is_file():
            _GREMLINS_JS_CACHE = _VENDOR_JS_PATH.read_text(encoding="utf-8", errors="ignore")
        else:
            _GREMLINS_JS_CACHE = ""
    return _GREMLINS_JS_CACHE


async def run_seeded_monkey_burst(
    page: Page,
    ctx,
    seed_str: str,
    duration_cap_sec: float = 2.0,
    max_actions: int = 24,
) -> dict:
    """Inject marmelab/gremlins.js with a deterministic CRC32 seed and target safe interactive UI."""
    if duration_cap_sec <= 0.4:
        return {"actions": 0, "new_page_errors": [], "ran": False}

    bundle = _load_gremlins_bundle()
    seed_int = (zlib.crc32((seed_str or "antihero").encode("utf-8")) & 0xFFFFFFFF) or 1337
    err_before = len(getattr(ctx, "page_errors", []))

    try:
        has_gremlins = await page.evaluate("() => Boolean(window.gremlins)")
        if not has_gremlins and bundle:
            await page.add_script_tag(content=bundle)

        async def _unleash():
            return await page.evaluate(
                """async ({ seedInt, maxActions }) => {
                    const g = window.gremlins;
                    if (!g || !g.createHorde) {
                        return { ran: false, actions: 0 };
                    }
                    const rand = new g.Chance(seedInt);
                    const origin = location.origin;
                    const dangerRe = /로그아웃|logout|sign\\s*out|회원탈퇴|탈퇴|delete\\s*account|계정\\s*삭제|결제|checkout|buy\\s*now/i;

                    const isSafeEl = (el) => {
                        if (!el || !el.isConnected) return false;
                        const tag = el.tagName;
                        if (tag === 'INPUT' && (el.type || '').toLowerCase() === 'file') return false;
                        if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
                        const st = window.getComputedStyle(el);
                        if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
                        const r = el.getBoundingClientRect();
                        if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > window.innerHeight) return false;
                        const anchor = tag === 'A' ? el : el.closest('a');
                        if (anchor) {
                            const href = (anchor.getAttribute('href') || '').trim();
                            if (anchor.getAttribute('target') === '_blank' || anchor.hasAttribute('download')) return false;
                            if (/^(mailto:|tel:|javascript:)/i.test(href)) return false;
                            if (href) {
                                try {
                                    if (new URL(href, origin).origin !== origin) return false;
                                } catch {
                                    return false;
                                }
                            }
                        }
                        const lbl = (el.innerText || el.getAttribute('aria-label') || el.value || '').trim();
                        if (dangerRe.test(lbl)) return false;
                        return true;
                    };

                    const getTargets = () => Array.from(
                        document.querySelectorAll('button, a[href], input:not([type="file"]), select, [role="button"], [role="tab"]')
                    ).filter(isSafeEl);

                    let actionCount = 0;
                    const pickTargetPoint = () => {
                        const els = getTargets();
                        if (!els.length) {
                            return [
                                rand.integer({ min: 10, max: Math.max(20, window.innerWidth - 10) }),
                                rand.integer({ min: 10, max: Math.max(20, window.innerHeight - 10) }),
                            ];
                        }
                        const el = els[rand.integer({ min: 0, max: els.length - 1 })];
                        const r = el.getBoundingClientRect();
                        return [r.left + r.width / 2, r.top + r.height / 2];
                    };

                    const horde = g.createHorde({
                        randomizer: rand,
                        species: [
                            g.species.clicker({
                                clickTypes: ['click'],
                                showAction: () => {},
                                positionSelector: pickTargetPoint,
                                canClick: (el) => {
                                    const interactive = el && (el.closest('button, a, input, select, [role="button"], [role="tab"]') || el);
                                    if (!isSafeEl(interactive)) return false;
                                    actionCount += 1;
                                    return true;
                                },
                            }),
                            g.species.formFiller({
                                showAction: () => {},
                                canFillElement: (el) => isSafeEl(el),
                            }),
                            g.species.scroller({
                                showAction: () => {},
                            }),
                        ],
                        mogwais: [g.mogwais.alert()],
                        strategies: [
                            g.strategies.allTogether({
                                nb: maxActions,
                                delay: 30,
                            }),
                        ],
                    });
                    await horde.unleash();
                    return { ran: true, actions: Math.max(actionCount, maxActions) };
                }""",
                {"seedInt": seed_int, "maxActions": max_actions},
            )

        res = await asyncio.wait_for(_unleash(), timeout=duration_cap_sec)
        await asyncio.sleep(0.12)
        new_errs = [e for e in getattr(ctx, "page_errors", [])[err_before:] if not is_benign_monkey_error(e)]
        return {
            "ran": bool(res.get("ran")),
            "actions": int(res.get("actions") or 0),
            "new_page_errors": new_errs,
        }
    except Exception:
        new_errs = [e for e in getattr(ctx, "page_errors", [])[err_before:] if not is_benign_monkey_error(e)]
        return {"ran": False, "actions": 0, "new_page_errors": new_errs}
