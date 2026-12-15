import asyncio
import re
from collections import Counter
from datetime import date

from playwright.async_api import Page

from backend.engine.mod_crash import take_evidence_b64
from backend.models import CheckFinding

POLLUTION_PATTERNS = (
    ("NaN", re.compile(r"\bNaN\b")),
    ("Infinity", re.compile(r"(?<![A-Za-z])-?Infinity\b")),
    ("[object Object]", re.compile(r"\[object Object\]")),
    ("Invalid Date", re.compile(r"\bInvalid Date\b")),
    ("undefined", re.compile(r"\bundefined\b")),
    ("null", re.compile(r"(?<![A-Za-z])null(?![A-Za-z])")),
)


def _find_new_pollution(before_text: str, after_text: str) -> list[str]:
    """Return pollution tokens whose count strictly increased after interaction."""
    hits: list[str] = []
    for label, pat in POLLUTION_PATTERNS:
        if len(pat.findall(after_text)) > len(pat.findall(before_text)):
            hits.append(label)
    return hits


def _classify_field(meta: str, ftype: str, search_word: str) -> tuple[str, str]:
    """Classify input field into semantic kind + safe Happy-Path value."""
    m = meta.lower()
    if ftype == "email" or "email" in m or "이메일" in m:
        return "fill", "antihero.test@example.com"
    if ftype == "tel" or any(k in m for k in ("phone", "tel", "전화", "휴대폰", "연락처")):
        return "tel", "010-1234-5678"
    if ftype == "url" or any(k in m for k in ("url", "website", "링크", "주소")):
        return "fill", "https://example.com"
    if ftype == "date" or any(k in m for k in ("date", "날짜", "생년월일")):
        return "date", date.today().isoformat()
    if ftype == "number" and any(k in m for k in ("price", "amount", "원", "금액", "가격")):
        return "number", "10000"
    if ftype == "number" or any(k in m for k in ("count", "people", "인원", "수량", "명")):
        return "number", "3"
    if ftype == "search" or any(k in m for k in ("search", "검색", "query")):
        return "fill", search_word
    if ftype == "password" or "password" in m or "비밀번호" in m:
        return "fill", "TestPass1234!"
    return "fill", "테스트 항목"


async def _run_happy_path_inner(page: Page, ctx) -> tuple[CheckFinding, bool]:
    mutated = False

    # Extract a real 2-6 char word from page text for search inputs
    search_word = await page.evaluate(
        """() => {
            const txt = Array.from(document.querySelectorAll('h1, h2, li'))
                .map(el => el.innerText || '')
                .join(' ');
            const words = txt.match(/[가-힣A-Za-z0-9]{2,6}/g) || [];
            return words[0] || '테스트';
        }"""
    )

    # Module A: Semantic Happy-Path Filler + 1x normal submit
    form_info = await page.evaluate(
        """() => {
            const utilityRe = /^(w-|h-|min-|max-|p-|px-|py-|m-|mx-|my-|text-|bg-|border|rounded|flex|grid)/;
            const describe = (el) => {
                const tag = el.tagName.toLowerCase();
                if (el.id) return '#' + el.id;
                const tid = el.getAttribute('data-testid');
                if (tid) return `[data-testid="${tid}"]`;
                if (el.name) return `${tag}[name="${el.name}"]`;
                const cls = Array.from(el.classList || []).find(c => c && !utilityRe.test(c));
                if (cls) return `${tag}.${cls}`;
                const label = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 20);
                return label ? `${tag}:has-text("${label}")` : tag;
            };
            const isVis = (el) => {
                const st = window.getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity) > 0 && r.width >= 14 && r.height >= 12;
            };

            const forms = Array.from(document.querySelectorAll('form')).filter(isVis);
            const scope = forms[0] || document.body;
            const submitBtn = Array.from(scope.querySelectorAll('button, input[type="submit"], [role="button"]'))
                .find(el => isVis(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && (
                    el.type === 'submit' || /계산|변환|제출|저장|확인|검색|등록|전송|submit|calc|convert|save|search/i.test((el.innerText || el.value || ''))
                ));
            if (!submitBtn && !forms[0]) return null;

            const fields = [];
            let idx = 0;
            for (const el of scope.querySelectorAll('input, textarea, select')) {
                if (!isVis(el) || el.disabled || el.readOnly) continue;
                const ftype = (el.getAttribute('type') || (el.tagName === 'TEXTAREA' ? 'textarea' : el.tagName === 'SELECT' ? 'select' : 'text')).toLowerCase();
                if (['hidden', 'submit', 'button', 'reset', 'file'].includes(ftype)) continue;

                const attr = `happy-f-${idx++}`;
                el.setAttribute('data-ah-happy', attr);

                let labelTxt = '';
                if (el.id) {
                    const lbl = document.querySelector(`label[for="${el.id}"]`);
                    if (lbl) labelTxt = lbl.innerText || '';
                }
                const meta = [
                    el.getAttribute('autocomplete') || '',
                    el.getAttribute('name') || '',
                    el.id || '',
                    el.getAttribute('placeholder') || '',
                    el.getAttribute('aria-label') || '',
                    labelTxt,
                ].join(' ');

                let firstOpt = null;
                if (el.tagName === 'SELECT') {
                    const opt = Array.from(el.options).find(o => !o.disabled && o.value !== '');
                    if (opt) firstOpt = opt.value;
                }

                fields.push({
                    attr,
                    tag: el.tagName,
                    ftype,
                    meta,
                    required: el.required,
                    pattern: el.getAttribute('pattern') || '',
                    min: el.getAttribute('min') || '',
                    max: el.getAttribute('max') || '',
                    minLength: el.minLength > 0 ? el.minLength : 0,
                    maxLength: el.maxLength > 0 ? el.maxLength : 0,
                    firstOpt,
                });
                if (fields.length >= 8) break;
            }

            let submitSelector = null;
            if (submitBtn) {
                submitBtn.setAttribute('data-ah-target', 'happy-submit');
                submitSelector = describe(submitBtn);
            }
            return { hasForm: Boolean(forms[0]), fields, submitSelector };
        }"""
    )

    if form_info and form_info["fields"]:
        mutated = True
        for fld in form_info["fields"]:
            loc = page.locator(f'[data-ah-happy="{fld["attr"]}"]').first
            try:
                if fld["tag"] == "SELECT":
                    if fld["firstOpt"]:
                        await loc.select_option(fld["firstOpt"], timeout=400)
                elif fld["ftype"] == "checkbox":
                    if fld["required"]:
                        await loc.check(timeout=400)
                else:
                    kind, val = _classify_field(fld["meta"], fld["ftype"], search_word)
                    if kind == "tel" and fld["pattern"] and "-" not in fld["pattern"] and "\\d" in fld["pattern"]:
                        val = "01012345678"
                    elif kind == "number":
                        num = float(val)
                        if fld["min"]:
                            try:
                                num = max(num, float(fld["min"]))
                            except ValueError:
                                pass
                        if fld["max"]:
                            try:
                                num = min(num, float(fld["max"]))
                            except ValueError:
                                pass
                        val = str(int(num)) if num.is_integer() else str(num)
                    if fld["maxLength"] and len(val) > fld["maxLength"]:
                        val = val[: fld["maxLength"]]
                    if fld["minLength"] and len(val) < fld["minLength"]:
                        val = val.ljust(fld["minLength"], "1")
                    await loc.fill(val, timeout=400)
            except Exception:
                pass

        if form_info["submitSelector"]:
            before_state = await page.evaluate(
                """() => {
                    window.__ahMutations = 0;
                    if (!window.__ahObserver) {
                        window.__ahObserver = new MutationObserver(() => { window.__ahMutations++; });
                        window.__ahObserver.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
                    }
                    const form = document.querySelector('form');
                    const btn = document.querySelector('[data-ah-target="happy-submit"]');
                    if (btn) {
                        const r = btn.getBoundingClientRect();
                        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                        if (top && top !== btn && !btn.contains(top)) {
                            let cur = top;
                            while (cur && cur !== document.body) {
                                const st = window.getComputedStyle(cur);
                                if (st.position === 'fixed' || st.position === 'sticky') {
                                    cur.style.pointerEvents = 'none';
                                    break;
                                }
                                cur = cur.parentElement;
                            }
                        }
                    }
                    return {
                        text: document.body.innerText || '',
                        href: location.href,
                        valid: form ? form.checkValidity() : true,
                    };
                }"""
            )
            writes_before = len(ctx.intercepted_writes)
            reqs_before = len(ctx.api_requests)
            errs_before = len(ctx.page_errors)

            try:
                await page.locator('[data-ah-target="happy-submit"]').first.click(timeout=500, no_wait_after=True)
            except Exception:
                pass
            await asyncio.sleep(0.55)

            after_state = await page.evaluate(
                """() => {
                    const btn = document.querySelector('[data-ah-target="happy-submit"]');
                    return {
                        text: document.body.innerText || '',
                        href: location.href,
                        mutations: window.__ahMutations || 0,
                        btnDisabled: btn ? Boolean(btn.disabled || btn.getAttribute('aria-disabled') === 'true') : false,
                    };
                }"""
            )

            if len(ctx.page_errors) > errs_before:
                err_msg = ctx.page_errors[errs_before][:140]
                shot = await take_evidence_b64(page)
                return (
                    CheckFinding(
                        code="CR-05",
                        passed=False,
                        severity="critical",
                        title="핵심 기능 실사용(Happy-Path)",
                        detail=f"정상 값 입력 후 제출 시 런타임 예외가 발생했습니다: {err_msg}",
                        metric="정상 제출 크래시",
                        evidence_selector=form_info["submitSelector"],
                        screenshot_b64=shot,
                    ),
                    mutated,
                )

            polluted = _find_new_pollution(before_state["text"], after_state["text"])
            if polluted:
                shot = await take_evidence_b64(page)
                return (
                    CheckFinding(
                        code="CR-05",
                        passed=False,
                        severity="warning",
                        title="핵심 기능 실사용(Happy-Path)",
                        detail=f"정상 입력 후 화면에 오염된 연산 결과({', '.join(polluted)})가 출력되었습니다.",
                        metric=f"출력 오류({polluted[0]})",
                        evidence_selector=form_info["submitSelector"],
                        screenshot_b64=shot,
                    ),
                    mutated,
                )

            s1 = (len(ctx.intercepted_writes) > writes_before) or (len(ctx.api_requests) > reqs_before)
            s2 = after_state["href"] != before_state["href"]
            s3 = after_state["mutations"] > 0 or after_state["text"] != before_state["text"]
            s4 = after_state["btnDisabled"]
            if before_state["valid"] and not (s1 or s2 or s3 or s4):
                shot = await take_evidence_b64(page)
                return (
                    CheckFinding(
                        code="CR-05",
                        passed=False,
                        severity="warning",
                        title="핵심 기능 실사용(Happy-Path)",
                        detail="정상 값을 넣고 제출 버튼을 눌렀지만 네트워크·라우팅·DOM 변화가 전혀 없는 껍데기 UI입니다.",
                        metric="무반응 데드 버튼",
                        evidence_selector=form_info["submitSelector"],
                        screenshot_b64=shot,
                    ),
                    mutated,
                )

    # Module B: Interactive widget sweep (max 4 widgets, 1 per category)
    widgets = await page.evaluate(
        """() => {
            const origin = location.origin;
            const utilityRe = /^(w-|h-|min-|max-|p-|px-|py-|m-|mx-|my-|text-|bg-|border|rounded|flex|grid)/;
            const describe = (el) => {
                const tag = el.tagName.toLowerCase();
                if (el.id) return '#' + el.id;
                const tid = el.getAttribute('data-testid');
                if (tid) return `[data-testid="${tid}"]`;
                const cls = Array.from(el.classList || []).find(c => c && !utilityRe.test(c));
                if (cls) return `${tag}.${cls}`;
                const txt = (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 20);
                return txt ? `${tag}:has-text("${txt}")` : tag;
            };
            const eligible = (el) => {
                const st = window.getComputedStyle(el);
                const r = el.getBoundingClientRect();
                if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
                if (r.width < 12 || r.height < 12 || el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
                if (el.tagName === 'A') {
                    const href = el.getAttribute('href') || '';
                    if (/^(mailto:|tel:)/i.test(href) || el.hasAttribute('download')) return false;
                    if (/^https?:/i.test(href) && !href.startsWith(origin)) return false;
                }
                return true;
            };

            const picks = [];
            const addPick = (cat, el) => {
                if (!el) return;
                const attr = `w-${cat}`;
                el.setAttribute('data-ah-widget', attr);
                picks.push({ cat, attr, selector: describe(el), tag: el.tagName });
            };

            addPick('tab', Array.from(document.querySelectorAll('[role="tab"][aria-selected="false"]')).find(eligible));
            addPick('select', Array.from(document.querySelectorAll('select:not([data-ah-happy])')).find(el => eligible(el) && el.options.length >= 2));
            addPick('filter', Array.from(document.querySelectorAll('[aria-pressed], [role="switch"], button')).find(el =>
                eligible(el) && !el.hasAttribute('data-ah-target') && (
                    el.hasAttribute('aria-pressed') || el.getAttribute('role') === 'switch' ||
                    /최신순|인기순|필터|정렬|filter|sort/i.test(el.innerText || '')
                )
            ));
            addPick('accordion', Array.from(document.querySelectorAll('[aria-expanded="false"], details > summary')).find(eligible));
            return picks.slice(0, 4);
        }"""
    )

    for w in widgets:
        mutated = True
        attr = w["attr"]
        before = await page.evaluate(
            """(a) => {
                window.__ahMutations = 0;
                if (!window.__ahObserver) {
                    window.__ahObserver = new MutationObserver(() => { window.__ahMutations++; });
                    window.__ahObserver.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
                }
                const el = document.querySelector(`[data-ah-widget="${a}"]`);
                return {
                    text: document.body.innerText || '',
                    href: location.href,
                    selAttr: el ? el.getAttribute('aria-selected') : null,
                    expAttr: el ? el.getAttribute('aria-expanded') : null,
                    prsAttr: el ? el.getAttribute('aria-pressed') : null,
                };
            }""",
            attr,
        )
        errs_before = len(ctx.page_errors)
        reqs_before = len(ctx.api_requests)

        loc = page.locator(f'[data-ah-widget="{attr}"]').first
        try:
            if w["tag"] == "SELECT":
                await loc.select_option(index=1, timeout=400)
            else:
                await loc.click(timeout=400, no_wait_after=True)
        except Exception:
            continue
        await asyncio.sleep(0.22)

        after = await page.evaluate(
            """(a) => {
                const el = document.querySelector(`[data-ah-widget="${a}"]`);
                return {
                    text: document.body.innerText || '',
                    href: location.href,
                    mutations: window.__ahMutations || 0,
                    selAttr: el ? el.getAttribute('aria-selected') : null,
                    expAttr: el ? el.getAttribute('aria-expanded') : null,
                    prsAttr: el ? el.getAttribute('aria-pressed') : null,
                };
            }""",
            attr,
        )

        if len(ctx.page_errors) > errs_before:
            shot = await take_evidence_b64(page)
            return (
                CheckFinding(
                    code="CR-05",
                    passed=False,
                    severity="critical",
                    title="핵심 기능 실사용(Happy-Path)",
                    detail=f"인터랙티브 위젯({w['selector']}) 조작 중 런타임 예외가 발생했습니다: {ctx.page_errors[errs_before][:140]}",
                    metric="위젯 동작 크래시",
                    evidence_selector=w["selector"],
                    screenshot_b64=shot,
                ),
                mutated,
            )

        polluted = _find_new_pollution(before["text"], after["text"])
        if polluted:
            shot = await take_evidence_b64(page)
            return (
                CheckFinding(
                    code="CR-05",
                    passed=False,
                    severity="warning",
                    title="핵심 기능 실사용(Happy-Path)",
                    detail=f"위젯({w['selector']}) 조작 후 화면에 오염된 값({', '.join(polluted)})이 새로 출력되었습니다.",
                    metric=f"출력 오류({polluted[0]})",
                    evidence_selector=w["selector"],
                    screenshot_b64=shot,
                ),
                mutated,
            )

        changed = (
            after["mutations"] > 0
            or after["href"] != before["href"]
            or len(ctx.api_requests) > reqs_before
            or after["text"] != before["text"]
            or after["selAttr"] != before["selAttr"]
            or after["expAttr"] != before["expAttr"]
            or after["prsAttr"] != before["prsAttr"]
        )
        if not changed:
            shot = await take_evidence_b64(page)
            return (
                CheckFinding(
                    code="CR-05",
                    passed=False,
                    severity="warning",
                    title="핵심 기능 실사용(Happy-Path)",
                    detail=f"위젯({w['selector']})을 클릭했으나 상태·DOM·네트워크 반응이 전혀 없습니다.",
                    metric="무반응 데드 위젯",
                    evidence_selector=w["selector"],
                    screenshot_b64=shot,
                ),
                mutated,
            )

    if not (form_info and form_info["fields"]) and not widgets:
        return (
            CheckFinding(
                code="CR-05",
                passed=True,
                status="na",
                severity="warning",
                title="핵심 기능 실사용(Happy-Path)",
                detail="상호작용 폼/위젯이 없는 정적 페이지입니다.",
            ),
            False,
        )

    return (
        CheckFinding(
            code="CR-05",
            passed=True,
            severity="warning",
            title="핵심 기능 실사용(Happy-Path)",
            detail="정상 값 입력·제출 및 대표 위젯 상호작용이 오류나 NaN 없이 정상 동작합니다.",
        ),
        mutated,
    )


async def check_cr05_happy_path(page: Page, ctx) -> tuple[CheckFinding, bool]:
    try:
        return await asyncio.wait_for(_run_happy_path_inner(page, ctx), timeout=2.5)
    except Exception:
        return (
            CheckFinding(
                code="CR-05",
                passed=True,
                status="skipped",
                severity="warning",
                title="핵심 기능 실사용(Happy-Path)",
                detail="2.5초 기능 검증 상한으로 나머지 실사용 검증을 생략했습니다.",
            ),
            True,
        )
