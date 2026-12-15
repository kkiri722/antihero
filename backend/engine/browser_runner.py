import asyncio
import hashlib
import time
from dataclasses import dataclass, field
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

from playwright.async_api import async_playwright

from backend.engine import grader, mod_bounce, mod_crash, mod_functional, mod_growth, mod_leak, mod_slop
from backend.guards.domain_guard import is_payment_domain, resolve_and_check_host
from backend.models import CheckFinding, ModulesResult, Verdict

MAX_SCAN_SEC = 15.0
MAX_BYTES = 15 * 1024 * 1024
MAX_JS_BUNDLES = 12
MAX_JS_TEXT_BYTES = 2 * 1024 * 1024
MAX_INLINE_BYTES = 512 * 1024


@dataclass
class ScanContext:
    target_url: str
    allow_internal_demo: bool = False
    demo_origin: str = ""
    start_ts: float = field(default_factory=time.monotonic)
    deadline: float = field(default_factory=lambda: time.monotonic() + MAX_SCAN_SEC)
    total_bytes: int = 0
    cap_reached: bool = False
    intercepted_writes: list[dict] = field(default_factory=list)
    blocked_write_urls: set[str] = field(default_factory=set)
    api_requests: list[dict] = field(default_factory=list)
    responses: list[dict] = field(default_factory=list)
    cdp_bytes_by_url: dict[str, int] = field(default_factory=dict)
    js_bundles: list[dict] = field(default_factory=list)
    inline_scripts: list[str] = field(default_factory=list)
    doc_headers: dict[str, str] = field(default_factory=dict)
    same_origin_headers: list[dict[str, str]] = field(default_factory=list)
    set_cookie_headers: list[str] = field(default_factory=list)
    error_bodies: list[dict] = field(default_factory=list)
    next_data_json: str = ""
    detected_stack: list[str] = field(default_factory=list)
    console_errors: list[dict] = field(default_factory=list)
    console_logs: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)
    _host_cache: dict[str, bool] = field(default_factory=dict)

    def remaining(self) -> float:
        return max(0.0, self.deadline - time.monotonic())


def _normalize_endpoint(url: str, body_hash: str = "") -> str:
    p = urlparse(url)
    sorted_q = urlencode(sorted(parse_qsl(p.query, keep_blank_values=True)))
    base = urlunparse((p.scheme, p.netloc, p.path, "", sorted_q, ""))
    return f"{base}#{body_hash}" if body_hash else base


def _origin(url: str) -> str:
    p = urlparse(url)
    return f"{p.scheme}://{p.netloc}".lower()


async def _detect_tech_stack(page, ctx: ScanContext) -> list[str]:
    """Zero-dependency passive tech stack fingerprint."""
    stack: list[str] = []
    headers = ctx.doc_headers
    if headers.get("x-vercel-id") or "vercel" in headers.get("server", "").lower():
        stack.append("Vercel")
    elif headers.get("x-nf-request-id") or "netlify" in headers.get("server", "").lower():
        stack.append("Netlify")
    if headers.get("cf-ray"):
        stack.append("Cloudflare")

    try:
        dom_flags = await page.evaluate(
            """() => {
                const html = document.documentElement.outerHTML.slice(0, 60000);
                const scripts = Array.from(document.querySelectorAll('script[src]')).map(s => s.src).join(' ');
                const tw = Array.from(document.querySelectorAll('*')).slice(0, 80)
                    .some(el => /\\b(flex|grid|px-|py-|bg-|text-)\\b/.test((el.className || '').toString()));
                return {
                    nextjs: Boolean(document.getElementById('__NEXT_DATA__')) || /\\/_next\\//.test(scripts + html),
                    nuxt: Boolean(window.__NUXT__),
                    astro: Boolean(document.querySelector('astro-island')),
                    vite: /\\/@vite|assets\\/index-/.test(scripts),
                    react: Boolean(document.getElementById('root') || document.getElementById('__next') || window.__REACT_DEVTOOLS_GLOBAL_HOOK__),
                    tailwind: tw,
                    supabase: /supabase\\.co/i.test(html + scripts),
                    firebase: /firebaseapp\\.com|firebasejs/i.test(html + scripts),
                    stripe: /js\\.stripe\\.com/i.test(scripts),
                };
            }"""
        )
        js_blob = "\n".join(b["text"][:40000] for b in ctx.js_bundles[:4])
        if dom_flags.get("nextjs"):
            stack.append("Next.js")
        elif dom_flags.get("nuxt"):
            stack.append("Nuxt")
        elif dom_flags.get("astro"):
            stack.append("Astro")
        elif dom_flags.get("vite"):
            stack.append("Vite")
        if dom_flags.get("react") or "react" in js_blob.lower()[:10000]:
            stack.append("React")
        if dom_flags.get("tailwind"):
            stack.append("Tailwind CSS")
        if dom_flags.get("supabase") or "supabase.co" in js_blob:
            stack.append("Supabase")
        if dom_flags.get("firebase") or "firebaseConfig" in js_blob:
            stack.append("Firebase")
        if dom_flags.get("stripe"):
            stack.append("Stripe")
    except Exception:
        pass
    return list(dict.fromkeys(stack))


async def _run_growth_probes(
    target_url: str,
    allow_internal_demo: bool,
    demo_origin: str,
) -> tuple[CheckFinding, CheckFinding]:
    gr01, raw_head = await mod_growth.check_gr01_raw_og(
        target_url, allow_internal_demo=allow_internal_demo, demo_origin=demo_origin
    )
    gr02 = await mod_growth.check_gr02_crawl_and_404(
        target_url, raw_head, allow_internal_demo=allow_internal_demo, demo_origin=demo_origin
    )
    return gr01, gr02


async def _run_scan_inner(
    target_url: str,
    allow_internal_demo: bool = False,
    demo_origin: str = "",
) -> tuple[ModulesResult, Verdict, float, int, list[str], dict]:
    ctx = ScanContext(
        target_url=target_url,
        allow_internal_demo=allow_internal_demo,
        demo_origin=demo_origin.lower().rstrip("/"),
    )
    js_tasks: list[asyncio.Task] = []
    growth_task = asyncio.create_task(
        _run_growth_probes(target_url, allow_internal_demo=allow_internal_demo, demo_origin=ctx.demo_origin)
    )

    async with async_playwright() as p:
        browser = await p.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--proxy-bypass-list=127.0.0.1,localhost"],
        )
        context = await browser.new_context(
            viewport={"width": 1440, "height": 900},
            ignore_https_errors=False,
        )
        page = await context.new_page()

        async def handle_route(route):
            req = route.request
            url = req.url
            method = req.method.upper()
            parsed = urlparse(url)
            host = (parsed.hostname or "").lower()

            if parsed.scheme in ("data", "blob", "about"):
                await route.continue_()
                return

            body_hash = ""
            if method in ("POST", "PUT", "DELETE", "PATCH"):
                try:
                    raw_body = req.post_data or ""
                    if raw_body:
                        body_hash = hashlib.sha256(raw_body.encode("utf-8", errors="ignore")).hexdigest()[:8]
                except Exception:
                    pass
                ctx.blocked_write_urls.add(url)
                ctx.intercepted_writes.append(
                    {
                        "method": method,
                        "url": url,
                        "normalized_endpoint": _normalize_endpoint(url, body_hash),
                        "ts": time.monotonic(),
                        "reason": "write_method",
                    }
                )
                await route.abort("blockedbyclient")
                return

            if is_payment_domain(host):
                ctx.blocked_write_urls.add(url)
                ctx.intercepted_writes.append(
                    {
                        "method": method,
                        "url": url,
                        "normalized_endpoint": _normalize_endpoint(url),
                        "ts": time.monotonic(),
                        "reason": "payment_domain",
                    }
                )
                await route.abort("blockedbyclient")
                return

            req_origin = _origin(url)
            is_demo_req = ctx.allow_internal_demo and req_origin == ctx.demo_origin
            if not is_demo_req:
                allowed = ctx._host_cache.get(host)
                if allowed is None:
                    allowed, _ = await asyncio.to_thread(resolve_and_check_host, host)
                    ctx._host_cache[host] = allowed
                if not allowed:
                    await route.abort("blockedbyclient")
                    return

            if ctx.total_bytes >= MAX_BYTES and req.resource_type != "document":
                ctx.cap_reached = True
                await route.abort("blockedbyclient")
                return

            if not is_demo_req and parsed.scheme in ("http", "https") and req.resource_type in ("document", "fetch", "xhr"):
                try:
                    resp = await route.fetch(max_redirects=0)
                    if 300 <= resp.status < 400:
                        loc = resp.headers.get("location") or ""
                        if loc:
                            next_url = urljoin(url, loc)
                            np = urlparse(next_url)
                            nhost = (np.hostname or "").lower()
                            if np.scheme.lower() not in ("http", "https") or not nhost:
                                await route.abort("blockedbyclient")
                                return
                            n_allowed = ctx._host_cache.get(nhost)
                            if n_allowed is None:
                                n_allowed, _ = await asyncio.to_thread(resolve_and_check_host, nhost)
                                ctx._host_cache[nhost] = n_allowed
                            if not n_allowed:
                                await route.abort("blockedbyclient")
                                return
                    await route.fulfill(response=resp)
                    return
                except Exception:
                    pass

            await route.continue_()

        await context.route("**/*", handle_route)
        try:
            await context.route_web_socket("**/*", lambda ws: ws.close())
        except Exception:
            pass

        # CDP wire transfer telemetry for LK-02 & MAX_BYTES enforcement
        cdp_urls: dict[str, str] = {}
        cdp_recv: dict[str, int] = {}
        try:
            cdp = await context.new_cdp_session(page)
            await cdp.send("Network.enable")

            def _on_req_will_send(ev):
                redir = ev.get("redirectResponse")
                if redir:
                    rurl = redir.get("url", "")
                    rlen = int(redir.get("encodedDataLength") or 0)
                    if rurl and rlen > 0:
                        ctx.cdp_bytes_by_url[rurl] = ctx.cdp_bytes_by_url.get(rurl, 0) + rlen
                        ctx.total_bytes += rlen

            def _on_resp_recv(ev):
                rid = ev.get("requestId")
                rurl = (ev.get("response") or {}).get("url")
                if rid and rurl:
                    cdp_urls[rid] = rurl

            def _on_data_recv(ev):
                rid = ev.get("requestId")
                dlen = int(ev.get("encodedDataLength") or 0)
                if rid and dlen > 0:
                    cdp_recv[rid] = cdp_recv.get(rid, 0) + dlen
                    ctx.total_bytes += dlen
                    if ctx.total_bytes >= MAX_BYTES:
                        ctx.cap_reached = True

            def _on_loading_finished(ev):
                rid = ev.get("requestId")
                rurl = cdp_urls.get(rid)
                total_len = int(ev.get("encodedDataLength") or 0)
                streamed = cdp_recv.get(rid, 0)
                best = max(total_len, streamed)
                if rurl and best > 0:
                    if best > streamed:
                        ctx.total_bytes += best - streamed
                    ctx.cdp_bytes_by_url[rurl] = max(ctx.cdp_bytes_by_url.get(rurl, 0), best)
                    for r in ctx.responses:
                        if r["url"] == rurl:
                            r["size_bytes"] = max(r["size_bytes"], best)

            cdp.on("Network.requestWillBeSent", _on_req_will_send)
            cdp.on("Network.responseReceived", _on_resp_recv)
            cdp.on("Network.dataReceived", _on_data_recv)
            cdp.on("Network.loadingFinished", _on_loading_finished)
        except Exception:
            pass

        def on_request(req):
            if req.resource_type in ("fetch", "xhr") or "/api" in req.url or "/demo-api" in req.url:
                body_hash = ""
                try:
                    raw_body = req.post_data or ""
                    if raw_body:
                        body_hash = hashlib.sha256(raw_body.encode("utf-8", errors="ignore")).hexdigest()[:8]
                except Exception:
                    pass
                ctx.api_requests.append(
                    {
                        "method": req.method.upper(),
                        "url": req.url,
                        "normalized_endpoint": _normalize_endpoint(req.url, body_hash),
                        "ts": time.monotonic(),
                        "resource_type": req.resource_type,
                    }
                )

        async def _capture_js(resp):
            try:
                if len(ctx.js_bundles) >= MAX_JS_BUNDLES:
                    return
                body = await resp.body()
                if len(body) <= MAX_JS_TEXT_BYTES:
                    ctx.js_bundles.append(
                        {"url": resp.url, "text": body.decode("utf-8", errors="ignore")}
                    )
            except Exception:
                pass

        async def _capture_error_body(resp):
            try:
                if len(ctx.error_bodies) >= 6:
                    return
                ctype = resp.headers.get("content-type", "").lower()
                if not any(t in ctype for t in ("text/", "json", "html", "xml")):
                    return
                body = (await resp.body())[:65536]
                ctx.error_bodies.append(
                    {"url": resp.url, "status": resp.status, "text": body.decode("utf-8", errors="ignore")}
                )
            except Exception:
                pass

        async def _capture_cookies(resp):
            try:
                if hasattr(resp, "header_values"):
                    vals = await resp.header_values("set-cookie")
                    ctx.set_cookie_headers.extend(vals)
                elif resp.headers.get("set-cookie"):
                    ctx.set_cookie_headers.append(resp.headers["set-cookie"])
            except Exception:
                pass

        def on_response(resp):
            headers = {k.lower(): v for k, v in resp.headers.items()}
            cl = headers.get("content-length")
            cl_bytes = int(cl) if cl and cl.isdigit() else 0
            cdp_bytes = ctx.cdp_bytes_by_url.get(resp.url, 0)
            size_bytes = max(cdp_bytes, cl_bytes)
            if cdp_bytes == 0 and cl_bytes > 0:
                ctx.total_bytes += cl_bytes
            rtype = resp.request.resource_type
            same_orig = _origin(resp.url) == _origin(target_url)
            if same_orig:
                if rtype == "document" and not ctx.doc_headers:
                    ctx.doc_headers = headers
                ctx.same_origin_headers.append(headers)
                if "set-cookie" in headers:
                    js_tasks.append(asyncio.create_task(_capture_cookies(resp)))
                if resp.status >= 400:
                    js_tasks.append(asyncio.create_task(_capture_error_body(resp)))

            ctx.responses.append(
                {
                    "url": resp.url,
                    "status": resp.status,
                    "content_type": headers.get("content-type", ""),
                    "size_bytes": size_bytes,
                    "resource_type": rtype,
                    "ts": time.monotonic(),
                }
            )
            if rtype == "script" and resp.status < 400:
                js_tasks.append(asyncio.create_task(_capture_js(resp)))

        def on_console(msg):
            if msg.type == "error":
                loc_url = ""
                try:
                    loc_url = (msg.location or {}).get("url", "") or ""
                except Exception:
                    pass
                ctx.console_errors.append({"text": msg.text, "url": loc_url})
            elif len(ctx.console_logs) < 60:
                try:
                    txt = (msg.text or "")[:400]
                    if txt:
                        ctx.console_logs.append(txt)
                except Exception:
                    pass

        page.on("request", on_request)
        page.on("response", on_response)
        page.on("console", on_console)
        page.on("pageerror", lambda err: ctx.page_errors.append(str(err)))

        try:
            nav_ms = int(min(6.0, max(1.5, ctx.remaining())) * 1000)
            await page.goto(target_url, wait_until="domcontentloaded", timeout=nav_ms)
            try:
                await page.wait_for_load_state(
                    "networkidle", timeout=int(min(1.2, max(0.3, ctx.remaining())) * 1000)
                )
            except Exception:
                pass
            await asyncio.sleep(min(0.45, max(0.0, ctx.remaining())))

            if js_tasks:
                await asyncio.gather(*js_tasks, return_exceptions=True)

            try:
                dom_capture = await page.evaluate(
                    """() => ({
                        inline: Array.from(document.querySelectorAll('script:not([src])'))
                            .map(s => s.textContent || '')
                            .filter(t => t.trim().length > 0),
                        nextData: document.getElementById('__NEXT_DATA__')?.textContent || '',
                        htmlExcerpt: (document.body?.innerText || '').slice(0, 65536),
                    })"""
                )
                acc = 0
                for s in dom_capture["inline"]:
                    if acc + len(s) <= MAX_INLINE_BYTES:
                        ctx.inline_scripts.append(s)
                        acc += len(s)
                ctx.next_data_json = (dom_capture.get("nextData") or "")[:MAX_INLINE_BYTES]
                if dom_capture.get("htmlExcerpt"):
                    ctx.error_bodies.append(
                        {"url": target_url, "status": 200, "text": dom_capture["htmlExcerpt"]}
                    )
            except Exception:
                pass

            ctx.detected_stack = await _detect_tech_stack(page, ctx)

            site_fingerprint: dict = {
                "url": target_url,
                "host": (urlparse(target_url).hostname or "").lower(),
                "title": "",
                "og_title": "",
                "headings": [],
                "button_texts": [],
                "asset_names": [],
                "api_paths": [],
            }
            try:
                dom_fp = await page.evaluate(
                    """() => {
                        const title = (document.title || '').trim();
                        const og = (document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '').trim();
                        const headings = Array.from(document.querySelectorAll('h1, h2'))
                            .map(el => (el.innerText || '').trim())
                            .filter(t => t.length >= 2)
                            .slice(0, 8);
                        const buttons = Array.from(document.querySelectorAll('button, a'))
                            .map(el => (el.innerText || '').trim())
                            .filter(t => t.length >= 2 && t.length <= 40)
                            .slice(0, 12);
                        const origin = window.location.origin;
                        const generic = new Set(['favicon.ico', 'index.js', 'app.js', 'main.js', 'style.css', 'index.css']);
                        const assets = [];
                        for (const el of document.querySelectorAll('img[src], script[src], link[href]')) {
                            const raw = el.getAttribute('src') || el.getAttribute('href') || '';
                            if (!raw || raw.startsWith('data:')) continue;
                            try {
                                const u = new URL(raw, origin);
                                if (u.origin !== origin) continue;
                                const fname = u.pathname.split('/').pop() || '';
                                if (fname.length >= 4 && !generic.has(fname.toLowerCase())) {
                                    assets.push(fname.split('.')[0]);
                                }
                            } catch {}
                            if (assets.length >= 10) break;
                        }
                        return { title, og_title: og, headings, button_texts: buttons, asset_names: assets };
                    }"""
                )
                site_fingerprint.update(dom_fp)
            except Exception:
                pass

            profile_flags = {"dom_auth": False, "dom_form": False, "auth_wall": False}
            try:
                profile_flags = await page.evaluate(
                    """() => {
                        const authRe = /login|signin|sign in|signup|sign up|auth|로그인|회원가입/i;
                        const hasPw = !!document.querySelector('input[type="password"]');
                        const hasAuthEl = Array.from(document.querySelectorAll('a, button, form')).some((el) => {
                            const txt = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('action') || el.getAttribute('href') || '').trim();
                            return authRe.test(txt);
                        });
                        const hasVisibleForm = Array.from(document.querySelectorAll('form')).some((f) => {
                            return !!f.querySelector('input:not([type="hidden"]), textarea, select');
                        });
                        const bodyLen = (document.body?.innerText || '').trim().length;
                        const authWall = hasPw || (hasAuthEl && bodyLen < 450);
                        return { dom_auth: hasPw || hasAuthEl, dom_form: hasVisibleForm, auth_wall: authWall };
                    }"""
                )
            except Exception:
                pass

            # Non-destructive desktop checks
            bn02 = await mod_bounce.check_bn02_popup(page, threshold=0.35, label="데스크톱")
            bn04 = await mod_bounce.check_bn04_dark_mode(page)
            lg01 = await mod_growth.check_lg01_forms_and_privacy(page)
            slop_findings, slop_score = await mod_slop.run_slop_checks(page)
            cr03 = await mod_crash.check_cr03_assets_and_og(page, ctx)
            cr04 = mod_crash.check_cr04_stack_traces(ctx)
            leak_findings, extra_api_calls, wasted_gb = await mod_leak.run_leak_checks(page, ctx)
            lk09 = await mod_leak.check_lk09_hidden_admin(ctx)
            lk10 = mod_leak.check_lk10_pg_keys_runtime(ctx)
            leak_findings.extend([lk09, lk10])

            # Happy-Path real functional check (before destructive CR-01/02)
            if ctx.remaining() > 4.5:
                cr05, mutated_dom = await mod_functional.check_cr05_happy_path(page, ctx)
                if mutated_dom and ctx.remaining() > 2.5:
                    try:
                        await page.goto(
                            target_url,
                            wait_until="domcontentloaded",
                            timeout=int(min(2.5, max(1.0, ctx.remaining())) * 1000),
                        )
                        await asyncio.sleep(0.25)
                    except Exception:
                        pass
            else:
                cr05 = CheckFinding(
                    code="CR-05",
                    passed=True,
                    status="skipped",
                    severity="warning",
                    title="핵심 기능 실사용(Happy-Path)",
                    detail="잔여 시간 부족으로 실사용 기능 검증을 생략했습니다.",
                )

            # Destructive desktop checks
            cr01 = await mod_crash.check_cr01_rage_click(page, ctx)
            cr02 = await mod_crash.check_cr02_input_bomb(page, ctx)

            # Mobile 390x844 clean check
            if ctx.remaining() > 1.2:
                await page.set_viewport_size({"width": 390, "height": 844})
                try:
                    await page.goto(
                        target_url,
                        wait_until="domcontentloaded",
                        timeout=int(min(3.0, max(1.0, ctx.remaining())) * 1000),
                    )
                    await asyncio.sleep(0.25)
                except Exception:
                    pass
                bn01 = await mod_bounce.check_bn01_mobile(page)
                if bn02.passed:
                    mob_bn02 = await mod_bounce.check_bn02_popup(page, threshold=0.30, label="모바일")
                    if not mob_bn02.passed:
                        bn02 = mob_bn02
            else:
                bn01 = CheckFinding(
                    code="BN-01",
                    passed=True,
                    status="skipped",
                    severity="warning",
                    title="모바일(390px) 넘침·잘림",
                    detail="15초 하드 리밋으로 모바일 재검증을 생략했습니다.",
                )

            # Isolated cold-cache Slow 4G check
            bn03 = await mod_bounce.check_bn03_slow_3g(browser, target_url, ctx.remaining(), handle_route)

            try:
                gr01, gr02 = await asyncio.wait_for(growth_task, timeout=max(0.3, min(2.0, ctx.remaining())))
            except Exception:
                gr01 = CheckFinding(
                    code="GR-01", passed=True, status="skipped", severity="warning",
                    title="카톡·SNS 공유 미리보기(Raw OG)", detail="시간 상한으로 Raw OG 확인을 생략했습니다.",
                )
                gr02 = CheckFinding(
                    code="GR-02", passed=True, status="skipped", severity="warning",
                    title="검색 색인·Soft-404 차단", detail="시간 상한으로 robots/404 확인을 생략했습니다.",
                )

            modules = ModulesResult(
                crash=[cr01, cr02, cr03, cr04, cr05],
                leak=leak_findings,
                bounce=[bn01, bn02, bn03, bn04, gr01, gr02, lg01],
                slop=slop_findings,
            )
            has_auth = bool(profile_flags.get("dom_auth")) or any(
                tok in c.lower() for c in ctx.set_cookie_headers for tok in ("session", "token", "auth", "jwt", "sid")
            )
            has_backend = (
                bool(profile_flags.get("dom_form"))
                or bool(ctx.api_requests)
                or any(s in ctx.detected_stack for s in ("Supabase", "Firebase", "Next.js"))
            )

            elapsed = round(time.monotonic() - ctx.start_ts, 2)
            site_fingerprint["api_paths"] = list(
                dict.fromkeys(
                    urlparse(r["url"]).path
                    for r in ctx.api_requests
                    if _origin(r["url"]) == _origin(target_url) and urlparse(r["url"]).path
                )
            )[:12]
            site_fingerprint["_meta"] = {
                "slop_score": slop_score,
                "extra_api_calls": extra_api_calls,
                "wasted_gb": wasted_gb,
                "has_auth": has_auth,
                "has_backend": has_backend,
                "auth_wall": bool(profile_flags.get("auth_wall")),
            }
            verdict = grader.compute_verdict(
                modules,
                slop_score,
                extra_api_calls,
                wasted_gb,
                seed=target_url,
                duration_sec=elapsed,
                intercepted_writes=len(ctx.intercepted_writes),
                has_auth=has_auth,
                has_backend=has_backend,
                auth_wall_detected=bool(profile_flags.get("auth_wall")),
                scan_mode="quick",
            )
            return modules, verdict, elapsed, len(ctx.intercepted_writes), ctx.detected_stack, site_fingerprint
        finally:
            await context.close()
            await browser.close()


def _scan_sync(target_url: str, allow_internal_demo: bool, demo_origin: str):
    # Fresh loop in a worker thread: uvicorn --reload on Windows uses SelectorEventLoop, which can't spawn Chromium.
    return asyncio.run(
        asyncio.wait_for(
            _run_scan_inner(target_url, allow_internal_demo=allow_internal_demo, demo_origin=demo_origin),
            timeout=16.5,
        )
    )


async def run_one_pass_scan(
    target_url: str,
    allow_internal_demo: bool = False,
    demo_origin: str = "",
) -> tuple[ModulesResult, Verdict, float, int, list[str], dict]:
    return await asyncio.to_thread(_scan_sync, target_url, allow_internal_demo, demo_origin)
