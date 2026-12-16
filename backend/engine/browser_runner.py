import asyncio
import atexit
import hashlib
import re
import sys
import threading
import time
from dataclasses import dataclass, field
from typing import Callable, Optional
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

from playwright.async_api import async_playwright

from backend.engine import grader, mod_bounce, mod_crash, mod_functional, mod_growth, mod_leak, mod_monkey, mod_slop
from backend.guards.domain_guard import is_payment_domain, resolve_and_check_host
from backend.models import CheckFinding, ModulesResult, Verdict

MAX_SCAN_SEC = 25.0
MAX_BYTES = 15 * 1024 * 1024
MAX_JS_BUNDLES = 12
MAX_JS_TEXT_BYTES = 2 * 1024 * 1024
MAX_INLINE_BYTES = 512 * 1024


@dataclass(frozen=True)
class ScanPolicy:
    mode: str = "public_web"          # "public_web" | "local_mcp"
    allow_private_ip: bool = False    # True only for local_mcp
    block_writes: bool = True         # False only with explicit dev approval in local_mcp
    write_mock_delay_ms: int = 1100   # Virtual latency to verify loading-lock in CR-01
    max_duration_sec: float = 25.0    # Hard scan timeout budget
    max_transfer_mb: float = 15.0     # Hard cumulative byte budget
    storage_state_path: Optional[str] = None  # Authenticated Playwright storage state (MCP)


PUBLIC_WEB_POLICY = ScanPolicy()

_MOCK_BLOCKED_BODY = (
    '{"ok": false, "error": "ANTIHERO_WRITE_BLOCKED", '
    '"message": "Write blocked by Anti-Hero safety guard"}'
)
_MOCK_ERR_MARKERS = (
    "ANTIHERO_WRITE_BLOCKED",
    "Too Many Requests",
    "Failed to load resource",
    "status of 429",
    "Unexpected token",
)
_WS_MUTATION_RE = re.compile(r'"(?:mutation|insert|update|delete|upsert|remove|drop|set|write)"', re.IGNORECASE)
_BAAS_JSON_URL_RE = re.compile(
    r"(?:\.supabase\.co/rest/v1/|firestore\.googleapis\.com/|firebaseio\.com/|/api/(?:users|members|profiles|orders|customers|leads|admin))",
    re.IGNORECASE,
)
POOL_MAX_SCANS_BEFORE_RECYCLE = 50
_CHROMIUM_ARGS = [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--proxy-bypass-list=127.0.0.1,localhost",
]


@dataclass
class ScanContext:
    target_url: str
    policy: ScanPolicy = PUBLIC_WEB_POLICY
    allow_internal_demo: bool = False
    demo_origin: str = ""
    start_ts: float = field(default_factory=time.monotonic)
    deadline: float = field(default=0.0)
    max_bytes: int = field(default=MAX_BYTES)
    total_bytes: int = 0
    cap_reached: bool = False
    scan_phase: str = "PASSIVE_LOAD"
    current_step: str = "PASSIVE_LOAD"
    last_mock_write_ts: float = 0.0
    intercepted_writes: list[dict] = field(default_factory=list)
    blocked_write_urls: set[str] = field(default_factory=set)
    api_requests: list[dict] = field(default_factory=list)
    responses: list[dict] = field(default_factory=list)
    cdp_bytes_by_url: dict[str, int] = field(default_factory=dict)
    js_bundles: list[dict] = field(default_factory=list)
    inline_scripts: list[str] = field(default_factory=list)
    baas_json_bodies: list[dict] = field(default_factory=list)
    doc_headers: dict[str, str] = field(default_factory=dict)
    same_origin_headers: list[dict[str, str]] = field(default_factory=list)
    set_cookie_headers: list[str] = field(default_factory=list)
    error_bodies: list[dict] = field(default_factory=list)
    next_data_json: str = ""
    root_html: str = ""
    active_app_url: str = ""
    cta_hit_auth_wall: bool = False
    detected_stack: list[str] = field(default_factory=list)
    console_errors: list[dict] = field(default_factory=list)
    console_logs: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)
    _host_cache: dict[str, bool] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.deadline == 0.0:
            self.deadline = self.start_ts + self.policy.max_duration_sec
        self.max_bytes = int(self.policy.max_transfer_mb * 1024 * 1024)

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


def _is_pure_read_post_passive(url: str, raw_body: str) -> bool:
    """Allow pure GraphQL query / analytics POSTs only during PASSIVE_LOAD."""
    if mod_crash._is_analytics_write(url):
        return True
    path_low = urlparse(url).path.lower()
    body_low = (raw_body or "").lower()
    if "/graphql" in path_low or '"query"' in body_low:
        return "mutation" not in body_low
    return False


def _is_mock_write_artifact(ctx: ScanContext, text: str) -> bool:
    txt = text or ""
    if "ANTIHERO_WRITE_BLOCKED" in txt:
        return True
    if ctx.scan_phase != "ACTIVE_ATTACK" or ctx.current_step not in ("CR-01", "CR-05"):
        return False
    if ctx.last_mock_write_ts <= 0.0:
        return False
    if (time.monotonic() - ctx.last_mock_write_ts) > 0.35:
        return False
    return any(tok in txt for tok in _MOCK_ERR_MARKERS)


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


class _BrowserPool:
    """Thread-safe resident Chromium pool on a dedicated Playwright loop (recycled every 50 scans)."""

    def __init__(self) -> None:
        self._thread_lock = threading.Lock()
        self._thread: Optional[threading.Thread] = None
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._loop_ready = threading.Event()
        self._async_lock: Optional[asyncio.Lock] = None
        self._pw = None
        self._browser = None
        self._scan_count = 0
        self._active_scans = 0

    def _run_loop(self) -> None:
        if sys.platform == "win32":
            loop = asyncio.ProactorEventLoop()
        else:
            loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        self._loop = loop
        self._async_lock = asyncio.Lock()
        self._loop_ready.set()
        try:
            loop.run_forever()
        finally:
            pending = asyncio.all_tasks(loop)
            for t in pending:
                t.cancel()
            try:
                if pending:
                    loop.run_until_complete(asyncio.gather(*pending, return_exceptions=True))
            except Exception:
                pass
            loop.close()

    def ensure_loop(self) -> asyncio.AbstractEventLoop:
        with self._thread_lock:
            if self._thread is None or not self._thread.is_alive():
                self._loop_ready.clear()
                self._thread = threading.Thread(target=self._run_loop, name="antihero-pw-pool", daemon=True)
                self._thread.start()
        self._loop_ready.wait(timeout=5.0)
        assert self._loop is not None
        return self._loop

    async def acquire(self):
        assert self._async_lock is not None
        async with self._async_lock:
            if self._pw is None:
                self._pw = await async_playwright().start()
            if self._browser is None or not self._browser.is_connected():
                self._browser = await self._pw.chromium.launch(headless=True, args=_CHROMIUM_ARGS)
                self._scan_count = 0
            self._active_scans += 1
            self._scan_count += 1
            return self._browser

    async def release(self) -> None:
        assert self._async_lock is not None
        async with self._async_lock:
            self._active_scans = max(0, self._active_scans - 1)
            if self._scan_count >= POOL_MAX_SCANS_BEFORE_RECYCLE and self._active_scans == 0:
                if self._browser is not None:
                    try:
                        await self._browser.close()
                    except Exception:
                        pass
                    self._browser = None
                    self._scan_count = 0

    async def _close_all_async(self) -> None:
        if self._browser is not None:
            try:
                await self._browser.close()
            except Exception:
                pass
            self._browser = None
        if self._pw is not None:
            try:
                await self._pw.stop()
            except Exception:
                pass
            self._pw = None
        self._scan_count = 0
        self._active_scans = 0

    def shutdown(self) -> None:
        with self._thread_lock:
            loop = self._loop
            thread = self._thread
        if loop is None or thread is None or not thread.is_alive():
            return
        try:
            fut = asyncio.run_coroutine_threadsafe(self._close_all_async(), loop)
            fut.result(timeout=4.0)
        except Exception:
            pass
        try:
            loop.call_soon_threadsafe(loop.stop)
            thread.join(timeout=3.0)
        except Exception:
            pass
        with self._thread_lock:
            self._loop = None
            self._thread = None


_BROWSER_POOL = _BrowserPool()


def shutdown_browser_pool() -> None:
    """Cleanly close resident Chromium and stop the Playwright pool thread."""
    _BROWSER_POOL.shutdown()


atexit.register(shutdown_browser_pool)


def _notify_stage(on_stage: Optional[Callable[[str, int], None]], step: str, pct: int) -> None:
    if on_stage is None:
        return
    try:
        on_stage(step, pct)
    except Exception:
        pass


async def _run_scan_inner(
    target_url: str,
    allow_internal_demo: bool = False,
    demo_origin: str = "",
    policy: ScanPolicy = PUBLIC_WEB_POLICY,
    browser=None,
    on_stage: Optional[Callable[[str, int], None]] = None,
    target_platform: str = "desktop",
) -> tuple[ModulesResult, Verdict, float, int, list[str], dict]:
    ctx = ScanContext(
        target_url=target_url,
        policy=policy,
        allow_internal_demo=allow_internal_demo,
        demo_origin=demo_origin.lower().rstrip("/"),
    )
    js_tasks: list[asyncio.Task] = []
    growth_task = asyncio.create_task(
        _run_growth_probes(target_url, allow_internal_demo=allow_internal_demo, demo_origin=ctx.demo_origin)
    )

    if browser is not None:
        return await _scan_with_browser(
            browser, ctx, target_url, policy, js_tasks, growth_task, on_stage=on_stage, target_platform=target_platform
        )

    async with async_playwright() as p:
        owned_browser = await p.chromium.launch(headless=True, args=_CHROMIUM_ARGS)
        try:
            return await _scan_with_browser(
                owned_browser,
                ctx,
                target_url,
                policy,
                js_tasks,
                growth_task,
                on_stage=on_stage,
                target_platform=target_platform,
            )
        finally:
            await owned_browser.close()


async def _scan_with_browser(
    browser,
    ctx: ScanContext,
    target_url: str,
    policy: ScanPolicy,
    js_tasks: list[asyncio.Task],
    growth_task: asyncio.Task,
    on_stage: Optional[Callable[[str, int], None]] = None,
    target_platform: str = "desktop",
) -> tuple[ModulesResult, Verdict, float, int, list[str], dict]:
        ctx_kwargs: dict = {
            "viewport": {"width": 1440, "height": 900},
            "ignore_https_errors": False,
        }
        if policy.storage_state_path:
            ctx_kwargs["storage_state"] = policy.storage_state_path
        context = await browser.new_context(**ctx_kwargs)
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

            raw_body = ""
            body_hash = ""
            if method in ("POST", "PUT", "DELETE", "PATCH"):
                try:
                    raw_body = req.post_data or ""
                    if raw_body:
                        body_hash = hashlib.sha256(raw_body.encode("utf-8", errors="ignore")).hexdigest()[:8]
                except Exception:
                    pass

                # Allow SSRF-checked pure read POSTs (GraphQL query / analytics) only during PASSIVE_LOAD
                pass_passive_read = (
                    ctx.scan_phase == "PASSIVE_LOAD"
                    and method == "POST"
                    and _is_pure_read_post_passive(url, raw_body)
                )

                if policy.block_writes and not pass_passive_read:
                    ctx.blocked_write_urls.add(url)
                    ctx.intercepted_writes.append(
                        {
                            "method": method,
                            "url": url,
                            "normalized_endpoint": _normalize_endpoint(url, body_hash),
                            "body_hash": body_hash,
                            "ts": time.monotonic(),
                            "initiator_step": ctx.current_step,
                            "reason": "write_method",
                        }
                    )
                    if ctx.scan_phase == "ACTIVE_ATTACK" and policy.write_mock_delay_ms > 0:
                        delay_s = min(policy.write_mock_delay_ms / 1000.0, max(0.0, ctx.remaining() - 0.1))
                        if delay_s > 0:
                            await asyncio.sleep(delay_s)
                    ctx.last_mock_write_ts = time.monotonic()
                    try:
                        await route.fulfill(
                            status=429,
                            headers={
                                "Content-Type": "application/json",
                                "X-AntiHero-Mock": "blocked-write",
                            },
                            body=_MOCK_BLOCKED_BODY,
                        )
                    except Exception:
                        pass
                    return

            if policy.block_writes and is_payment_domain(host):
                ctx.blocked_write_urls.add(url)
                ctx.intercepted_writes.append(
                    {
                        "method": method,
                        "url": url,
                        "normalized_endpoint": _normalize_endpoint(url),
                        "body_hash": body_hash,
                        "ts": time.monotonic(),
                        "initiator_step": ctx.current_step,
                        "reason": "payment_domain",
                    }
                )
                try:
                    await route.abort("blockedbyclient")
                except Exception:
                    pass
                return

            req_origin = _origin(url)
            is_demo_req = ctx.allow_internal_demo and req_origin == ctx.demo_origin
            if not is_demo_req and not policy.allow_private_ip:
                allowed = ctx._host_cache.get(host)
                if allowed is None:
                    allowed, _ = await asyncio.to_thread(resolve_and_check_host, host)
                    ctx._host_cache[host] = allowed
                if not allowed:
                    try:
                        await route.abort("blockedbyclient")
                    except Exception:
                        pass
                    return

            if ctx.total_bytes >= ctx.max_bytes and req.resource_type != "document":
                ctx.cap_reached = True
                try:
                    await route.abort("blockedbyclient")
                except Exception:
                    pass
                return

            if (
                not is_demo_req
                and not policy.allow_private_ip
                and parsed.scheme in ("http", "https")
                and req.resource_type in ("document", "fetch", "xhr")
                and method in ("GET", "HEAD")
            ):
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

            try:
                await route.continue_()
            except Exception:
                pass

        await context.route("**/*", handle_route)

        async def handle_ws(ws):
            p_ws = urlparse(ws.url)
            ws_host = (p_ws.hostname or "").lower()
            is_demo_ws = (
                ctx.allow_internal_demo
                and bool(ctx.demo_origin)
                and p_ws.netloc.lower() == urlparse(ctx.demo_origin).netloc.lower()
            )
            if policy.block_writes and is_payment_domain(ws_host):
                try:
                    await ws.close()
                except Exception:
                    pass
                return
            if not is_demo_ws and not policy.allow_private_ip:
                allowed = ctx._host_cache.get(ws_host)
                if allowed is None:
                    allowed, _ = await asyncio.to_thread(resolve_and_check_host, ws_host)
                    ctx._host_cache[ws_host] = allowed
                if not allowed:
                    try:
                        await ws.close()
                    except Exception:
                        pass
                    return
            try:
                server = ws.connect_to_server()
            except Exception:
                return

            def on_client_msg(msg):
                if policy.block_writes:
                    if ctx.scan_phase == "ACTIVE_ATTACK":
                        ctx.intercepted_writes.append(
                            {
                                "method": "WS",
                                "url": ws.url,
                                "normalized_endpoint": _normalize_endpoint(ws.url),
                                "body_hash": "",
                                "ts": time.monotonic(),
                                "initiator_step": ctx.current_step,
                                "reason": "ws_active_drop",
                            }
                        )
                        return
                    msg_text = msg if isinstance(msg, str) else msg.decode("utf-8", errors="ignore")
                    if _WS_MUTATION_RE.search(msg_text):
                        ctx.intercepted_writes.append(
                            {
                                "method": "WS",
                                "url": ws.url,
                                "normalized_endpoint": _normalize_endpoint(ws.url),
                                "body_hash": "",
                                "ts": time.monotonic(),
                                "initiator_step": ctx.current_step,
                                "reason": "ws_passive_mutation",
                            }
                        )
                        return
                try:
                    server.send(msg)
                except Exception:
                    pass

            ws.on_message(on_client_msg)

        try:
            await context.route_web_socket("**/*", handle_ws)
        except Exception:
            pass

        # CDP wire transfer telemetry for LK-02 & max_bytes enforcement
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
                    if ctx.total_bytes >= ctx.max_bytes:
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

        async def _capture_baas_json(resp):
            try:
                if len(ctx.baas_json_bodies) >= 10:
                    return
                body = (await resp.body())[:65536]
                ctx.baas_json_bodies.append(
                    {"url": resp.url, "status": resp.status, "text": body.decode("utf-8", errors="ignore")}
                )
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
            ctype = headers.get("content-type", "").lower()
            same_orig = _origin(resp.url) == _origin(target_url)
            if same_orig:
                if rtype == "document" and not ctx.doc_headers:
                    ctx.doc_headers = headers
                ctx.same_origin_headers.append(headers)
                if "set-cookie" in headers:
                    js_tasks.append(asyncio.create_task(_capture_cookies(resp)))
                if resp.status >= 400:
                    js_tasks.append(asyncio.create_task(_capture_error_body(resp)))

            if (
                ctx.scan_phase == "PASSIVE_LOAD"
                and resp.status < 400
                and "json" in ctype
                and _BAAS_JSON_URL_RE.search(resp.url)
            ):
                js_tasks.append(asyncio.create_task(_capture_baas_json(resp)))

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
                if _is_mock_write_artifact(ctx, msg.text):
                    return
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

        def on_pageerror(err):
            msg = str(err)
            if _is_mock_write_artifact(ctx, msg):
                return
            ctx.page_errors.append(msg)

        page.on("request", on_request)
        page.on("response", on_response)
        page.on("console", on_console)
        page.on("pageerror", on_pageerror)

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
                ctx.root_html = (await page.content())[:32768]
            except Exception:
                pass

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

            has_auth_early = bool(profile_flags.get("dom_auth")) or any(
                tok in c.lower() for c in ctx.set_cookie_headers for tok in ("session", "token", "auth", "jwt", "sid")
            )
            has_backend_early = (
                bool(profile_flags.get("dom_form"))
                or bool(ctx.api_requests)
                or any(s in ctx.detected_stack for s in ("Supabase", "Firebase", "Next.js"))
            )
            early_profile = (
                "인증·백엔드 앱" if has_auth_early else ("데이터·폼 앱" if has_backend_early else "정적·랜딩 앱")
            )

            # ── Stage 1: 0ms passive checks + real modal close & mobile hamburger click ──
            _notify_stage(on_stage, "첫 화면 팝업 해제·레이아웃 검문 중...", 24)
            bn02 = await mod_bounce.check_bn02_popup(page, threshold=0.35, label="데스크톱")
            lg01 = await mod_growth.check_lg01_forms_and_privacy(page)
            slop_findings, slop_score = await mod_slop.run_slop_checks(page)
            cr03 = await mod_crash.check_cr03_assets_and_og(page, ctx)
            cr04 = mod_crash.check_cr04_stack_traces(ctx)

            _notify_stage(on_stage, "모바일(390px) 가려진 버튼·햄버거 메뉴 실클릭 중...", 34)
            await page.set_viewport_size({"width": 390, "height": 844})
            await asyncio.sleep(0.08)
            bn01 = await mod_bounce.check_bn01_mobile(page, ctx=ctx)
            if bn02.passed:
                mob_bn02 = await mod_bounce.check_bn02_popup(page, threshold=0.30, label="모바일")
                if not mob_bn02.passed:
                    bn02 = mob_bn02
            await page.set_viewport_size({"width": 1440, "height": 900})
            await asyncio.sleep(0.05)

            # ── Stage 2: Lightweight HTTP probes (LK-01..07, LK-09..10, GR-01, GR-02) ──
            _notify_stage(on_stage, "보안 헤더·시크릿·BaaS 누수 정밀 검문 중...", 46)
            leak_findings, extra_api_calls, wasted_gb = await mod_leak.run_leak_checks(
                page, ctx, site_profile=early_profile
            )
            lk07 = mod_leak.check_lk07_runtime_baas_pii(ctx)
            lk09 = await mod_leak.check_lk09_hidden_admin(ctx)
            lk10 = mod_leak.check_lk10_pg_keys_runtime(ctx)
            leak_findings.extend([lk07, lk09, lk10])

            try:
                gr01, gr02 = await asyncio.wait_for(growth_task, timeout=max(0.3, min(2.0, ctx.remaining())))
            except Exception:
                gr01 = CheckFinding(
                    code="GR-01", passed=True, status="skipped", axis="hygiene", severity="info",
                    title="카톡·SNS 공유 미리보기(Raw OG)", detail="시간 상한으로 Raw OG 확인을 생략했습니다.",
                )
                gr02 = CheckFinding(
                    code="GR-02", passed=True, status="skipped", severity="warning",
                    title="검색 색인·Soft-404 차단", detail="시간 상한으로 robots/404 확인을 생략했습니다.",
                )

            # ── Stage 3: ACTIVE_ATTACK (Deep Explorer CR-05 -> reload inner app -> CR-01 -> CR-02 -> gremlins.js) ──
            ctx.scan_phase = "ACTIVE_ATTACK"

            if ctx.remaining() > 2.2:
                _notify_stage(on_stage, "탭 순회·'시작하기' 진입으로 실제 기능 써보는 중...", 58)
                ctx.current_step = "CR-05"
                writes_before_cr05 = len(ctx.intercepted_writes)
                cr05_budget = min(6.0, max(2.2, ctx.remaining() - 7.5))
                cr05, mutated_dom = await mod_functional.check_cr05_happy_path(page, ctx, budget_sec=cr05_budget)
                writes_in_cr05 = len(ctx.intercepted_writes) > writes_before_cr05
                attack_url = ctx.active_app_url or target_url
                if (mutated_dom or writes_in_cr05) and ctx.remaining() > 2.0:
                    try:
                        await page.goto(
                            attack_url,
                            wait_until="domcontentloaded",
                            timeout=int(min(2.5, max(1.0, ctx.remaining())) * 1000),
                        )
                        await asyncio.sleep(0.2)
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

            _notify_stage(on_stage, "광클 5연타·입력 폭탄 & gremlins.js 몽키 폭격 중...", 72)
            if ctx.remaining() > 1.5:
                ctx.current_step = "CR-01"
                cr01 = await mod_crash.check_cr01_rage_click(page, ctx)
            else:
                cr01 = CheckFinding(
                    code="CR-01",
                    passed=True,
                    status="skipped",
                    severity="critical",
                    title="광클 중복 발사",
                    detail="잔여 시간 부족으로 광클 검증을 생략했습니다.",
                )

            ctx.last_mock_write_ts = 0.0
            if ctx.remaining() > 1.2:
                ctx.current_step = "CR-02"
                cr02 = await mod_crash.check_cr02_input_bomb(page, ctx)
                monkey_budget = min(1.8, max(0.0, ctx.remaining() - 4.5))
                if cr02.passed and monkey_budget > 0.5:
                    monkey_res = await mod_monkey.run_seeded_monkey_burst(
                        page,
                        ctx,
                        seed_str=ctx.active_app_url or target_url,
                        duration_cap_sec=monkey_budget,
                    )
                    if monkey_res["new_page_errors"]:
                        shot_m = await mod_crash.take_evidence_b64(page)
                        cr02 = CheckFinding(
                            code="CR-02",
                            passed=False,
                            severity="critical",
                            title="입력 폭탄 & 런타임 에러",
                            detail=(
                                f"gremlins.js 몽키 폭격({monkey_res['actions']}회) 중 미처리 런타임 예외가 터졌습니다: "
                                f"{monkey_res['new_page_errors'][0][:140]}"
                            ),
                            metric="몽키 폭격 크래시",
                            evidence_selector=cr02.evidence_selector or "body",
                            screenshot_b64=shot_m,
                        )
                    elif monkey_res["ran"] and monkey_res["actions"] > 0 and cr02.status == "pass":
                        cr02 = cr02.model_copy(
                            update={"detail": f"{cr02.detail} (gremlins.js {monkey_res['actions']}회 몽키 폭격 통과)"}
                        )
            else:
                cr02 = CheckFinding(
                    code="CR-02",
                    passed=True,
                    status="skipped",
                    severity="critical",
                    title="입력 폭탄 & 런타임 에러",
                    detail="잔여 시간 부족으로 입력 폭탄 검증을 생략했습니다.",
                )

            has_auth = bool(profile_flags.get("dom_auth")) or any(
                tok in c.lower() for c in ctx.set_cookie_headers for tok in ("session", "token", "auth", "jwt", "sid")
            )
            has_backend = (
                bool(profile_flags.get("dom_form"))
                or bool(ctx.active_app_url)
                or bool(ctx.api_requests)
                or any(s in ctx.detected_stack for s in ("Supabase", "Firebase", "Next.js"))
            )
            site_profile_now = (
                "인증·백엔드 앱" if has_auth else ("데이터·폼 앱" if has_backend else "정적·랜딩 앱")
            )

            # ── Stage 4: High-cost isolated checks (BN-03 Slow 4G + BN-04 Dark mode) ──
            _notify_stage(on_stage, "저속망(Slow 4G)·OS 다크모드 최종 확인 중...", 84)
            ctx.current_step = "STAGE_4"
            bn03 = await mod_bounce.check_bn03_slow_3g(
                browser, target_url, ctx.remaining(), handle_route, site_profile=site_profile_now
            )
            if ctx.remaining() >= 0.8:
                bn04 = await mod_bounce.check_bn04_dark_mode(page)
            else:
                bn04 = CheckFinding(
                    code="BN-04",
                    passed=True,
                    status="skipped",
                    severity="warning",
                    title="OS 다크모드 글자 증발",
                    detail="잔여 시간 부족으로 다크모드 대비 측정을 생략했습니다.",
                )

            modules = ModulesResult(
                crash=[cr01, cr02, cr03, cr04, cr05],
                leak=leak_findings,
                bounce=[bn01, bn02, bn03, bn04, gr01, gr02, lg01],
                slop=slop_findings,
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
                "auth_wall": bool(profile_flags.get("auth_wall")) or ctx.cta_hit_auth_wall,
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
                auth_wall_detected=bool(profile_flags.get("auth_wall")) or ctx.cta_hit_auth_wall,
                scan_mode="quick",
                target_platform=target_platform,
            )
            return modules, verdict, elapsed, len(ctx.intercepted_writes), ctx.detected_stack, site_fingerprint
        finally:
            try:
                await context.close()
            except Exception:
                pass


async def _run_pooled_scan(
    target_url: str,
    allow_internal_demo: bool,
    demo_origin: str,
    policy: ScanPolicy,
    on_stage: Optional[Callable[[str, int], None]] = None,
    target_platform: str = "desktop",
) -> tuple[ModulesResult, Verdict, float, int, list[str], dict]:
    browser = await _BROWSER_POOL.acquire()
    try:
        return await _run_scan_inner(
            target_url,
            allow_internal_demo=allow_internal_demo,
            demo_origin=demo_origin,
            policy=policy,
            browser=browser,
            on_stage=on_stage,
            target_platform=target_platform,
        )
    finally:
        await _BROWSER_POOL.release()


async def run_one_pass_scan(
    target_url: str,
    allow_internal_demo: bool = False,
    demo_origin: str = "",
    policy: ScanPolicy = PUBLIC_WEB_POLICY,
    on_stage: Optional[Callable[[str, int], None]] = None,
    target_platform: str = "desktop",
) -> tuple[ModulesResult, Verdict, float, int, list[str], dict]:
    pool_loop = _BROWSER_POOL.ensure_loop()
    cfut = asyncio.run_coroutine_threadsafe(
        asyncio.wait_for(
            _run_pooled_scan(
                target_url,
                allow_internal_demo,
                demo_origin,
                policy,
                on_stage=on_stage,
                target_platform=target_platform,
            ),
            timeout=policy.max_duration_sec + 2.5,
        ),
        pool_loop,
    )
    return await asyncio.wrap_future(cfut)
