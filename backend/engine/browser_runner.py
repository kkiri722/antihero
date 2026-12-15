import asyncio
import time
from dataclasses import dataclass, field
from urllib.parse import urlparse

from playwright.async_api import async_playwright

from backend.engine import grader, mod_bounce, mod_crash, mod_leak, mod_slop
from backend.guards.domain_guard import is_payment_domain, resolve_and_check_host
from backend.models import CheckFinding, ModulesResult, Verdict

MAX_SCAN_SEC = 15.0
MAX_BYTES = 15 * 1024 * 1024
MAX_JS_BUNDLES = 12
MAX_JS_TEXT_BYTES = 512 * 1024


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
    api_requests: list[dict] = field(default_factory=list)
    responses: list[dict] = field(default_factory=list)
    js_bundles: list[dict] = field(default_factory=list)
    console_errors: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)
    _host_cache: dict[str, bool] = field(default_factory=dict)

    def remaining(self) -> float:
        return max(0.0, self.deadline - time.monotonic())


def _normalize_endpoint(url: str) -> str:
    p = urlparse(url)
    return f"{p.scheme}://{p.netloc}{p.path}"


def _origin(url: str) -> str:
    p = urlparse(url)
    return f"{p.scheme}://{p.netloc}".lower()


async def _run_scan_inner(
    target_url: str,
    allow_internal_demo: bool = False,
    demo_origin: str = "",
) -> tuple[ModulesResult, Verdict, float, int]:
    ctx = ScanContext(
        target_url=target_url,
        allow_internal_demo=allow_internal_demo,
        demo_origin=demo_origin.lower().rstrip("/"),
    )
    js_tasks: list[asyncio.Task] = []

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

            if method in ("POST", "PUT", "DELETE", "PATCH"):
                ctx.intercepted_writes.append(
                    {
                        "method": method,
                        "url": url,
                        "normalized_endpoint": _normalize_endpoint(url),
                        "ts": time.monotonic(),
                        "reason": "write_method",
                    }
                )
                await route.abort("blockedbyclient")
                return

            if is_payment_domain(host):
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

            await route.continue_()

        await page.route("**/*", handle_route)

        def on_request(req):
            if req.resource_type in ("fetch", "xhr") or "/api" in req.url or "/demo-api" in req.url:
                ctx.api_requests.append(
                    {
                        "method": req.method.upper(),
                        "url": req.url,
                        "normalized_endpoint": _normalize_endpoint(req.url),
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

        def on_response(resp):
            headers = resp.headers
            cl = headers.get("content-length")
            size_bytes = int(cl) if cl and cl.isdigit() else 0
            ctx.total_bytes += size_bytes
            rtype = resp.request.resource_type
            ctx.responses.append(
                {
                    "url": resp.url,
                    "status": resp.status,
                    "content_type": headers.get("content-type", ""),
                    "size_bytes": size_bytes,
                    "resource_type": rtype,
                }
            )
            if rtype == "script" and resp.status < 400:
                js_tasks.append(asyncio.create_task(_capture_js(resp)))

        page.on("request", on_request)
        page.on("response", on_response)
        page.on("console", lambda msg: ctx.console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: ctx.page_errors.append(str(err)))

        try:
            nav_ms = int(min(6.0, max(1.5, ctx.remaining())) * 1000)
            await page.goto(target_url, wait_until="domcontentloaded", timeout=nav_ms)
            try:
                await page.wait_for_load_state("networkidle", timeout=int(min(1.8, max(0.3, ctx.remaining())) * 1000))
            except Exception:
                pass
            await asyncio.sleep(min(0.45, max(0.0, ctx.remaining())))

            if js_tasks:
                await asyncio.gather(*js_tasks, return_exceptions=True)

            # Non-destructive desktop checks
            bn02 = await mod_bounce.check_bn02_popup(page)
            slop_findings, slop_score = await mod_slop.run_slop_checks(page)
            cr03 = await mod_crash.check_cr03_assets_and_og(page, ctx)
            leak_findings, extra_api_calls, wasted_gb = await mod_leak.run_leak_checks(page, ctx)

            # Destructive desktop checks
            cr01 = await mod_crash.check_cr01_rage_click(page, ctx)
            cr02 = await mod_crash.check_cr02_input_bomb(page, ctx)

            # Mobile 390x844 clean check (fresh viewport reload so CR-02 input doesn't taint BN-01)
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
            else:
                bn01 = CheckFinding(
                    code="BN-01",
                    passed=True,
                    severity="warning",
                    title="모바일(390px) 넘침·잘림",
                    detail="15초 하드 리밋으로 모바일 재검증을 생략했습니다.",
                )

            # Slow 3G check on a separate page within remaining budget
            bn03 = await mod_bounce.check_bn03_slow_3g(context, target_url, ctx.remaining())

            modules = ModulesResult(
                crash=[cr01, cr02, cr03],
                leak=leak_findings,
                bounce=[bn01, bn02, bn03],
                slop=slop_findings,
            )
            verdict = grader.compute_verdict(modules, slop_score, extra_api_calls, wasted_gb)
            elapsed = round(time.monotonic() - ctx.start_ts, 2)
            return modules, verdict, elapsed, len(ctx.intercepted_writes)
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
) -> tuple[ModulesResult, Verdict, float, int]:
    return await asyncio.to_thread(_scan_sync, target_url, allow_internal_demo, demo_origin)
