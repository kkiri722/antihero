import asyncio
import copy
import hmac
import html
import json
import os
import re
import secrets
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Awaitable, Callable, Optional

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageDraw, ImageFont

from backend.engine import grader, mod_repo
from backend.engine.browser_runner import run_one_pass_scan, shutdown_browser_pool
from backend.guards.domain_guard import check_url_sync
from backend.guards.rate_cache import DAILY_IP_LIMIT, RATE_LIMIT_MSG, SCAN_SEMAPHORE, rate_cache
from backend.models import (
    AuthLoginRequest,
    AuthRegisterRequest,
    BeforeAfterDelta,
    ModulesResult,
    ScanRequest,
    ScanResponse,
    ShowcaseCreateRequest,
    ShowcaseUpdateRequest,
    UserPublic,
    Verdict,
)
from backend.reporter.hero_patch import build_fallback_hero_turn, generate_hero_turn
from backend.showcase_store import showcase_store


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    shutdown_browser_pool()


app = FastAPI(title="Anti-Hero API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DEMO_DISPLAY_URL = "https://demo-target.anti-hero.kr"
DEMO_STATS = {"order_hits": 0, "profile_hits": 0}
_HUGE_PNG_BYTES: bytes | None = None


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _today_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _get_client_ip(request: Request) -> str:
    cf_ip = (request.headers.get("cf-connecting-ip") or "").strip()
    if cf_ip:
        return cf_ip
    xff = (request.headers.get("x-forwarded-for") or "").strip()
    if xff:
        first = xff.split(",")[0].strip()
        if first:
            return first
    return request.client.host if request.client else "unknown"


def _get_huge_png() -> bytes:
    global _HUGE_PNG_BYTES
    if _HUGE_PNG_BYTES is None:
        # Uncompressible/high-entropy RGB image ~1.65MB to trigger LK-02 (>1.5MB) deterministically
        import os
        w, h = 900, 620
        raw = os.urandom(w * h * 3)
        im = Image.frombytes("RGB", (w, h), raw)
        buf = BytesIO()
        im.save(buf, format="PNG", compress_level=1)
        _HUGE_PNG_BYTES = buf.getvalue()
    return _HUGE_PNG_BYTES


@app.api_route("/health", methods=["GET", "HEAD"])
async def health():
    return {"ok": True}


_GRADE_RANK = {"DOA": 0, "BLEEDING": 1, "SPARED": 2}
_SENSITIVE_MASK_CODES = {"LK-03", "LK-04", "LK-05", "LK-07", "LK-10", "LK-11", "GH-01"}
_SECRET_TOKEN_RE = re.compile(r"(?:sk-[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{12,}|eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]+|ghp_[A-Za-z0-9]{10,})")
_FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansKR-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "C:/Windows/Fonts/malgunbd.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
]


def _load_og_font(size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    for path in _FONT_CANDIDATES:
        if Path(path).is_file():
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def _redact_secret_tokens(text: Optional[str]) -> Optional[str]:
    if not text:
        return text
    return _SECRET_TOKEN_RE.sub("[MASKED_SECRET]", text)


_PUBLIC_PATH_SUFFIX_RE = re.compile(r"@\s+[^\s,)\]]+")


def _count_critical_failures(modules_obj) -> int:
    if not modules_obj:
        return 0
    if hasattr(modules_obj, "model_dump"):
        modules_dict = modules_obj.model_dump()
    elif isinstance(modules_obj, dict):
        modules_dict = modules_obj
    else:
        return 0
    count = 0
    for grp in ("crash", "leak", "bounce", "repo"):
        for item in modules_dict.get(grp) or []:
            if (
                isinstance(item, dict)
                and not item.get("passed", True)
                and item.get("axis", "release") == "release"
                and item.get("severity") == "critical"
            ):
                count += 1
    return count


def _compute_before_after(
    prev_scan_id: Optional[str],
    verdict: Optional[Verdict],
    current_modules: Optional[ModulesResult] = None,
) -> Optional[BeforeAfterDelta]:
    if not prev_scan_id or not verdict:
        return None
    found = rate_cache.get_report(prev_scan_id.strip())
    if not found:
        return None
    prev_payload, _ = found
    prev_verdict = prev_payload.get("verdict") or {}
    prev_grade = prev_verdict.get("grade")
    if prev_grade not in _GRADE_RANK:
        return None
    prev_score = int(prev_verdict.get("total_score", 0))
    prev_tier = str(prev_verdict.get("benchmark_tier") or "")
    prev_crit = _count_critical_failures(prev_payload.get("modules"))
    curr_crit = _count_critical_failures(current_modules)
    return BeforeAfterDelta(
        prev_grade=prev_grade,
        prev_score=prev_score,
        prev_tier=prev_tier,
        grade_improved=_GRADE_RANK[verdict.grade] > _GRADE_RANK[prev_grade],
        score_delta=int(verdict.total_score) - prev_score,
        fixed_critical_count=max(0, prev_crit - curr_crit),
    )


def _finalize_and_persist_scan(
    resp: ScanResponse,
    *,
    prev_scan_id: Optional[str] = None,
    cache_key: Optional[str] = None,
    cache_suffix: str = "",
) -> ScanResponse:
    if resp.status != "completed" or resp.verdict is None:
        return resp
    if not resp.scan_id:
        resp.scan_id = secrets.token_urlsafe(6)
    resp.before_after = _compute_before_after(prev_scan_id, resp.verdict, resp.modules)
    owner_token = secrets.token_urlsafe(24)
    persisted_dump = resp.model_copy(update={"owner_token": None, "is_public_masked": False}).model_dump()
    rate_cache.save_report(resp.scan_id, persisted_dump, owner_token=owner_token)
    if cache_key:
        cache_dump = resp.model_copy(
            update={"before_after": None, "owner_token": None, "is_public_masked": False}
        ).model_dump()
        rate_cache.set_cached(cache_key, cache_dump, suffix=cache_suffix)
    resp.owner_token = owner_token
    resp.is_public_masked = False
    return resp


def _finalize_cached_hit(cached_payload: dict, prev_scan_id: Optional[str]) -> ScanResponse:
    cached_payload["cached"] = True
    cached_payload["owner_token"] = None
    cached_payload["is_public_masked"] = False
    if not cached_payload.get("scan_id"):
        cached_payload["scan_id"] = secrets.token_urlsafe(6)
    resp = ScanResponse(**cached_payload)
    if not rate_cache.get_report(resp.scan_id):
        rate_cache.save_report(
            resp.scan_id,
            resp.model_copy(update={"before_after": None, "owner_token": None, "is_public_masked": False}).model_dump(),
        )
    resp.before_after = _compute_before_after(prev_scan_id, resp.verdict, resp.modules)
    resp.owner_token = None
    return resp


def _mask_public_report(payload: dict) -> dict:
    masked = copy.deepcopy(payload)
    masked["owner_token"] = None
    masked["is_public_masked"] = True
    had_sensitive_fail = False
    modules = masked.get("modules") or {}
    for group_name in ("crash", "leak", "bounce", "slop", "repo"):
        items = modules.get(group_name)
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict):
                continue
            is_sens_fail = item.get("code") in _SENSITIVE_MASK_CODES and not item.get("passed", False)
            if is_sens_fail:
                had_sensitive_fail = True
                item["evidence_selector"] = "[공개 리포트에서 민감 증거 마스킹됨]"
                if item.get("detail"):
                    item["detail"] = _PUBLIC_PATH_SUFFIX_RE.sub("@ [공개 링크 마스킹됨]", item["detail"])
            if item.get("detail"):
                item["detail"] = _redact_secret_tokens(item["detail"])
            if item.get("evidence_selector"):
                item["evidence_selector"] = _redact_secret_tokens(item["evidence_selector"])
    hero = masked.get("hero_turn")
    if isinstance(hero, dict):
        if hero.get("agent_fix_prompt"):
            if had_sensitive_fail:
                hero["agent_fix_prompt"] = (
                    "공개 공유 링크에서는 보안상 원본 수정 프롬프트와 상세 경로가 숨겨져 있습니다.\n"
                    "직접 검문을 실행한 본인 브라우저에서만 원본 프롬프트와 상세 증거를 확인할 수 있습니다."
                )
            else:
                hero["agent_fix_prompt"] = _redact_secret_tokens(hero["agent_fix_prompt"])
        if hero.get("cleanup_fix_prompt"):
            hero["cleanup_fix_prompt"] = _redact_secret_tokens(hero["cleanup_fix_prompt"])
    return masked


def _render_og_png(payload: dict) -> bytes:
    verdict = payload.get("verdict") or {}
    grade = str(verdict.get("grade") or "UNKNOWN")
    score = int(verdict.get("total_score") or 0)
    tier = str(verdict.get("benchmark_tier") or "Anti-Hero Verdict")
    target = str(payload.get("target_url") or "")[:64]
    ba = payload.get("before_after")

    palette = {
        "SPARED": ((22, 163, 74), (20, 83, 45), "#22c55e"),
        "BLEEDING": ((234, 179, 8), (113, 63, 18), "#eab308"),
        "DOA": ((239, 68, 68), (127, 29, 29), "#ef4444"),
    }
    accent_rgb, badge_bg_rgb, _ = palette.get(grade, ((148, 163, 184), (30, 41, 59), "#94a3b8"))

    img = Image.new("RGB", (1200, 630), (11, 13, 18))
    draw = ImageDraw.Draw(img)
    draw.rectangle([28, 28, 1172, 602], fill=(17, 20, 28), outline=(45, 52, 68), width=2)
    draw.rectangle([28, 28, 1172, 36], fill=accent_rgb)

    f_brand = _load_og_font(26)
    f_grade = _load_og_font(76)
    f_score = _load_og_font(56)
    f_sub = _load_og_font(32)
    f_meta = _load_og_font(24)

    if isinstance(ba, dict) and int(ba.get("score_delta") or 0) > 0:
        prev_grade = str(ba.get("prev_grade") or "DOA")
        prev_score = int(ba.get("prev_score") or 0)
        score_delta = int(ba.get("score_delta") or 0)
        fixed_crit = int(ba.get("fixed_critical_count") or 0)
        prev_accent, prev_bg, _ = palette.get(prev_grade, ((148, 163, 184), (30, 41, 59), "#94a3b8"))

        draw.text((68, 70), "ANTI-HERO // 404 CUT  ·  BEFORE → AFTER", fill=(234, 179, 8), font=f_brand)
        draw.rounded_rectangle([68, 130, 480, 260], radius=12, fill=prev_bg, outline=prev_accent, width=2)
        draw.text((94, 146), f"BEFORE  {prev_grade}", fill=prev_accent, font=f_meta)
        draw.text((94, 188), f"{prev_score}점", fill=(226, 232, 240), font=f_score)

        draw.text((514, 174), "→", fill=(234, 179, 8), font=f_score)

        draw.rounded_rectangle([588, 130, 1132, 260], radius=12, fill=badge_bg_rgb, outline=accent_rgb, width=3)
        draw.text((614, 146), f"AFTER  {grade}", fill=accent_rgb, font=f_meta)
        draw.text((614, 188), f"{score}점", fill=(248, 250, 252), font=f_score)

        delta_msg = f"+{score_delta}점 수혈 완료" + (f"  ·  치명 결함 {fixed_crit}건 박멸" if fixed_crit > 0 else "")
        draw.rounded_rectangle([68, 286, 1132, 344], radius=8, fill=(20, 46, 32), outline=(34, 197, 94), width=2)
        draw.text((92, 298), delta_msg, fill=(134, 239, 172), font=f_sub)
        draw.text((68, 378), tier, fill=(248, 250, 252), font=f_sub)
        draw.text((68, 434), target, fill=(148, 163, 184), font=f_meta)
        draw.text((68, 534), "anti-hero.kr  |  Vibe-Coded App Release Gate", fill=(100, 116, 139), font=f_meta)
    else:
        draw.text((68, 72), "ANTI-HERO // 404 CUT", fill=(234, 179, 8), font=f_brand)
        draw.rounded_rectangle([68, 138, 430, 248], radius=12, fill=badge_bg_rgb, outline=accent_rgb, width=3)
        draw.text((92, 152), grade, fill=accent_rgb, font=f_grade)

        draw.text((860, 148), f"{score} / 100", fill=(248, 250, 252), font=f_score)
        draw.text((68, 296), tier, fill=(248, 250, 252), font=f_sub)
        draw.text((68, 368), target, fill=(148, 163, 184), font=f_meta)
        draw.text((68, 534), "anti-hero.kr  |  Vibe-Coded App Release Gate", fill=(100, 116, 139), font=f_meta)

    buf = BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def _render_badge_svg(payload: dict) -> str:
    verdict = payload.get("verdict") or {}
    grade = str(verdict.get("grade") or "UNKNOWN")
    score = int(verdict.get("total_score") or 0)
    color = {"SPARED": "#16a34a", "BLEEDING": "#ca8a04", "DOA": "#dc2626"}.get(grade, "#475569")
    left_txt = "ANTI-HERO"
    right_txt = html.escape(f"{grade} {score}/100")
    left_w = 82
    right_w = max(96, len(right_txt) * 7 + 18)
    total_w = left_w + right_w
    left_x = left_w // 2
    right_x = left_w + right_w // 2
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{total_w}" height="22" role="img" aria-label="{left_txt}: {right_txt}">'
        f'<rect width="{left_w}" height="22" rx="3" fill="#18181b"/>'
        f'<rect x="{left_w - 3}" width="{right_w + 3}" height="22" rx="3" fill="{color}"/>'
        f'<rect x="{left_w - 3}" width="6" height="22" fill="{color}"/>'
        f'<g fill="#ffffff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" font-weight="700">'
        f'<text x="{left_x}" y="15">{left_txt}</text>'
        f'<text x="{right_x}" y="15">{right_txt}</text>'
        f'</g></svg>'
    )


async def _emit(emit: Optional[Callable[[str, int], Awaitable[None]]], step: str, pct: int) -> None:
    if emit is not None:
        await emit(step, pct)


async def _execute_scan(
    req: ScanRequest,
    request: Request,
    emit: Optional[Callable[[str, int], Awaitable[None]]] = None,
) -> ScanResponse:
    now_iso = _now_iso()
    main_loop = asyncio.get_running_loop()

    def _stage_bridge(step: str, pct: int) -> None:
        if emit is None:
            return
        try:
            main_loop.call_soon_threadsafe(lambda: asyncio.create_task(_emit(emit, step, pct)))
        except Exception:
            pass

    await _emit(emit, "검문소 게이트 확인 중...", 8)

    if req.is_demo:
        await _emit(emit, "데모 샌드박스에서 쓰기 차단 가드 가동 중...", 25)
        # Hit this server's own port directly (request.base_url is the Vite proxy host in dev).
        port = request.scope["server"][1]
        base_url = f"http://127.0.0.1:{port}"
        internal_url = f"{base_url}/demo-target"
        async with SCAN_SEMAPHORE:
            modules, verdict, elapsed, intercepted_writes, detected_stack, _ = await run_one_pass_scan(
                internal_url,
                allow_internal_demo=True,
                demo_origin=base_url,
                on_stage=_stage_bridge,
                target_platform=req.target_platform,
            )
        await _emit(emit, "AI 처방 프롬프트 생성 중...", 85)
        hero = await generate_hero_turn(DEMO_DISPLAY_URL, verdict, modules, detected_stack=detected_stack)
        if hero.headline:
            verdict.headline = hero.headline
        resp = ScanResponse(
            status="completed",
            target_url=DEMO_DISPLAY_URL,
            scanned_at=now_iso,
            cached=False,
            scan_mode="quick",
            duration_sec=elapsed,
            intercepted_writes_count=intercepted_writes,
            detected_stack=detected_stack,
            verdict=verdict,
            modules=modules,
            hero_turn=hero,
        )
        return _finalize_and_persist_scan(resp, prev_scan_id=req.prev_scan_id)

    url_raw = (req.url or "").strip()
    github_raw = (req.github_url or "").strip()
    if not github_raw and url_raw and mod_repo.parse_github_repo_url(url_raw):
        github_raw = url_raw
        url_raw = ""

    # GitHub-only mode (no deployed URL required, 0 LLM tokens, no Playwright)
    if not url_raw and github_raw:
        parsed_only = mod_repo.parse_github_repo_url(github_raw)
        if not parsed_only:
            return ScanResponse(
                status="repo_mismatch",
                easter_egg_message=mod_repo.INVALID_GITHUB_URL_MSG,
                target_url=github_raw,
                scanned_at=now_iso,
                scan_mode="repo",
                github_url=github_raw,
            )
        canonical_gh = f"https://github.com/{parsed_only[0]}/{parsed_only[1]}"
        if not req.force:
            cached_payload = rate_cache.get_cached(canonical_gh, suffix="|repo-only")
            if cached_payload:
                await _emit(emit, "최근 검사 결과 캐시 확인 중...", 92)
                return _finalize_cached_hit(cached_payload, req.prev_scan_id)

        client_ip = _get_client_ip(request)
        if DAILY_IP_LIMIT > 0 and not rate_cache.check_and_increment_ip(client_ip, _today_utc(), limit=DAILY_IP_LIMIT):
            return ScanResponse(
                status="rate_limited",
                easter_egg_message=RATE_LIMIT_MSG,
                target_url=canonical_gh,
                scanned_at=now_iso,
                scan_mode="repo",
                github_url=canonical_gh,
            )

        t0 = time.monotonic()
        try:
            await _emit(emit, "GitHub 레포 스냅샷 내려받는 중...", 28)
            async with SCAN_SEMAPHORE:
                snapshot = await mod_repo.fetch_repo_snapshot(parsed_only[0], parsed_only[1])
            await _emit(emit, "시크릿·고아파일·패키지 0토큰 정적 분석 중...", 64)
            repo_findings = mod_repo.run_repo_checks(snapshot)
            protected_assets = mod_repo.collect_protected_assets(snapshot)
            detected_stack = mod_repo.extract_repo_tech_stack(snapshot)
            elapsed = round(time.monotonic() - t0, 2)
            modules = ModulesResult(repo=repo_findings)
            await _emit(emit, "상용 기준 100점 채점 및 리포트 저장 중...", 88)
            verdict = grader.compute_verdict(
                modules,
                slop_score=0,
                extra_api_calls=0,
                wasted_bandwidth_gb=0.0,
                seed=canonical_gh,
                duration_sec=elapsed,
                intercepted_writes=0,
                scan_mode="repo",
            )
            hero = build_fallback_hero_turn(
                canonical_gh,
                verdict,
                modules,
                detected_stack=detected_stack,
                protected_assets=protected_assets,
            )
            resp = ScanResponse(
                status="completed",
                target_url=canonical_gh,
                scanned_at=now_iso,
                cached=False,
                scan_mode="repo",
                github_url=canonical_gh,
                duration_sec=elapsed,
                intercepted_writes_count=0,
                detected_stack=detected_stack,
                verdict=verdict,
                modules=modules,
                hero_turn=hero,
            )
            return _finalize_and_persist_scan(
                resp,
                prev_scan_id=req.prev_scan_id,
                cache_key=canonical_gh,
                cache_suffix="|repo-only",
            )
        except ValueError as exc:
            return ScanResponse(
                status="error",
                easter_egg_message=str(exc),
                target_url=canonical_gh,
                scanned_at=now_iso,
                scan_mode="repo",
                github_url=canonical_gh,
            )
        except Exception as exc:
            return ScanResponse(
                status="error",
                easter_egg_message=f"GitHub 레포 분석 중 오류가 났어: {str(exc)[:120]}",
                target_url=canonical_gh,
                scanned_at=now_iso,
                scan_mode="repo",
                github_url=canonical_gh,
            )

    parsed_repo: tuple[str, str] | None = None
    canonical_gh: str | None = None
    if github_raw:
        parsed_repo = mod_repo.parse_github_repo_url(github_raw)
        if not parsed_repo:
            return ScanResponse(
                status="repo_mismatch",
                easter_egg_message=mod_repo.INVALID_GITHUB_URL_MSG,
                target_url=url_raw,
                scanned_at=now_iso,
                scan_mode="deep",
                github_url=github_raw,
            )
        canonical_gh = f"https://github.com/{parsed_repo[0]}/{parsed_repo[1]}"

    guard = check_url_sync(url_raw)
    if not guard.allowed:
        return ScanResponse(
            status="blocked_easter_egg",
            easter_egg_type=guard.reason,
            easter_egg_message=guard.easter_egg_message,
            target_url=guard.normalized_url,
            scanned_at=now_iso,
            scan_mode="deep" if parsed_repo else "quick",
            github_url=canonical_gh,
        )

    cache_suffix = (
        (f"|gh:{parsed_repo[0].lower()}/{parsed_repo[1].lower()}" if parsed_repo else "")
        + f"|plat:{req.target_platform}"
    )
    if not req.force:
        cached_payload = rate_cache.get_cached(guard.normalized_url, suffix=cache_suffix)
        if cached_payload:
            await _emit(emit, "최근 검사 결과 캐시 확인 중...", 92)
            return _finalize_cached_hit(cached_payload, req.prev_scan_id)

    client_ip = _get_client_ip(request)
    if DAILY_IP_LIMIT > 0 and not rate_cache.check_and_increment_ip(client_ip, _today_utc(), limit=DAILY_IP_LIMIT):
        return ScanResponse(
            status="rate_limited",
            easter_egg_message=RATE_LIMIT_MSG,
            target_url=guard.normalized_url,
            scanned_at=now_iso,
            scan_mode="deep" if parsed_repo else "quick",
            github_url=canonical_gh,
        )

    protected_assets: list[str] = []
    try:
        await _emit(emit, "브라우저 검문 환경 준비 중...", 10)
        async with SCAN_SEMAPHORE:
            if parsed_repo:
                scan_task = run_one_pass_scan(
                    guard.normalized_url,
                    allow_internal_demo=False,
                    on_stage=_stage_bridge,
                    target_platform=req.target_platform,
                )
                repo_task = mod_repo.fetch_repo_snapshot(parsed_repo[0], parsed_repo[1])
                scan_res, repo_res = await asyncio.gather(scan_task, repo_task, return_exceptions=True)
                if isinstance(scan_res, BaseException):
                    raise scan_res
                if isinstance(repo_res, BaseException):
                    return ScanResponse(
                        status="error",
                        easter_egg_message=str(repo_res),
                        target_url=guard.normalized_url,
                        scanned_at=now_iso,
                        scan_mode="deep",
                        github_url=canonical_gh,
                    )
                modules, verdict, elapsed, intercepted_writes, detected_stack, fp = scan_res
                matched, _ = mod_repo.verify_repo_matches_site(repo_res, fp)
                if not matched:
                    return ScanResponse(
                        status="repo_mismatch",
                        easter_egg_message=mod_repo.REPO_MISMATCH_MSG,
                        target_url=guard.normalized_url,
                        scanned_at=now_iso,
                        scan_mode="deep",
                        github_url=canonical_gh,
                    )
                all_repo_findings = mod_repo.run_repo_checks(repo_res)
                # Deduplicate LK-09 / LK-10 between runtime leak_findings and repo static checks
                leak_by_code = {f.code: f for f in modules.leak}
                lk03 = leak_by_code.get("LK-03")
                if lk03 and not lk03.passed and lk03.severity == "warning" and "단순 공개 노출" in lk03.detail:
                    leak_by_code["LK-03"] = lk03.model_copy(
                        update={
                            "axis": "hygiene",
                            "severity": "info",
                            "detail": lk03.detail + " (퍼블릭 GitHub 연동 모드 — 정리 참고)",
                        }
                    )
                lk01 = leak_by_code.get("LK-01")
                live_lk01_clean = bool(lk01 and lk01.passed and lk01.status == "pass")
                dedup_repo = []
                for rf in all_repo_findings:
                    if rf.code in ("LK-07", "LK-09", "LK-10") and rf.code in leak_by_code:
                        lf = leak_by_code[rf.code]
                        if not lf.passed and not rf.passed:
                            sev = "critical" if (lf.severity == "critical" or rf.severity == "critical") else lf.severity
                            leak_by_code[rf.code] = lf.model_copy(
                                update={
                                    "severity": sev,
                                    "detail": f"{lf.detail} · {rf.detail}",
                                    "evidence_selector": lf.evidence_selector or rf.evidence_selector,
                                }
                            )
                        elif not rf.passed or lf.status == "na":
                            leak_by_code[rf.code] = rf
                        continue
                    if rf.code == "LK-08" and not rf.passed and rf.severity == "warning" and live_lk01_clean:
                        rf = rf.model_copy(
                            update={
                                "axis": "hygiene",
                                "severity": "info",
                                "detail": rf.detail + " (라이브 API 반복 검사는 통과 — 코드 참고)",
                            }
                        )
                    dedup_repo.append(rf)
                modules.leak = list(leak_by_code.values())
                modules.repo = dedup_repo
                protected_assets = mod_repo.collect_protected_assets(repo_res)
                detected_stack = mod_repo.merge_tech_stacks(
                    detected_stack, mod_repo.extract_repo_tech_stack(repo_res)
                )
                meta = fp.get("_meta") or {}
                verdict = grader.compute_verdict(
                    modules,
                    int(meta.get("slop_score", verdict.slop_score)),
                    int(meta.get("extra_api_calls", verdict.estimated_waste_per_1k_visitors.extra_api_calls)),
                    float(meta.get("wasted_gb", verdict.estimated_waste_per_1k_visitors.wasted_bandwidth_gb)),
                    seed=guard.normalized_url,
                    duration_sec=elapsed,
                    intercepted_writes=intercepted_writes,
                    has_auth=bool(meta.get("has_auth", False)),
                    has_backend=bool(meta.get("has_backend", False)),
                    auth_wall_detected=bool(meta.get("auth_wall", False)),
                    scan_mode="deep",
                    target_platform=req.target_platform,
                )
            else:
                modules, verdict, elapsed, intercepted_writes, detected_stack, _ = await run_one_pass_scan(
                    guard.normalized_url,
                    allow_internal_demo=False,
                    on_stage=_stage_bridge,
                    target_platform=req.target_platform,
                )

        await _emit(emit, "판정 및 수정 프롬프트 작성 중...", 92)
        hero = await generate_hero_turn(
            guard.normalized_url,
            verdict,
            modules,
            detected_stack=detected_stack,
            protected_assets=protected_assets,
        )
        if hero.headline:
            verdict.headline = hero.headline
        resp = ScanResponse(
            status="completed",
            target_url=guard.normalized_url,
            scanned_at=now_iso,
            cached=False,
            scan_mode="deep" if parsed_repo else "quick",
            target_platform=req.target_platform,
            github_url=canonical_gh,
            duration_sec=elapsed,
            intercepted_writes_count=intercepted_writes,
            detected_stack=detected_stack,
            verdict=verdict,
            modules=modules,
            hero_turn=hero,
        )
        return _finalize_and_persist_scan(
            resp,
            prev_scan_id=req.prev_scan_id,
            cache_key=guard.normalized_url,
            cache_suffix=cache_suffix,
        )
    except Exception as exc:
        return ScanResponse(
            status="error",
            easter_egg_message=f"검문 중 대상 사이트 응답이 끊겼어: {str(exc)[:120]}",
            target_url=guard.normalized_url,
            scanned_at=now_iso,
            scan_mode="deep" if parsed_repo else "quick",
            github_url=canonical_gh,
        )


@app.post("/api/scan", response_model=ScanResponse)
async def scan_site(req: ScanRequest, request: Request):
    return await _execute_scan(req, request)


@app.post("/api/scan/stream")
async def scan_site_stream(req: ScanRequest, request: Request):
    queue: asyncio.Queue[tuple[str, str] | None] = asyncio.Queue()
    max_pct = 0

    async def _on_stage(step: str, pct: int) -> None:
        nonlocal max_pct
        safe_pct = max(max_pct, min(98, int(pct)))
        max_pct = safe_pct
        await queue.put(("stage", json.dumps({"step": step, "pct": safe_pct}, ensure_ascii=False)))

    async def _runner() -> None:
        try:
            resp = await _execute_scan(req, request, emit=_on_stage)
            await queue.put(("result", resp.model_dump_json()))
        except Exception as exc:
            err = ScanResponse(
                status="error",
                easter_egg_message=f"스트림 검사 중 오류: {str(exc)[:120]}",
                target_url=req.url or req.github_url or "",
                scanned_at=_now_iso(),
            )
            await queue.put(("result", err.model_dump_json()))
        finally:
            await queue.put(None)

    task = asyncio.create_task(_runner())

    async def _event_gen():
        try:
            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=10.0)
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                if item is None:
                    break
                ev_name, data = item
                yield f"event: {ev_name}\ndata: {data}\n\n"
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(
        _event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/reports/{scan_id}")
async def get_public_report(scan_id: str, request: Request):
    found = rate_cache.get_report_with_owner(scan_id)
    if not found:
        return JSONResponse({"detail": "리포트를 찾을 수 없어."}, status_code=404)
    payload, _, stored_owner_token = found
    req_token = (request.headers.get("x-owner-token") or request.query_params.get("owner_token") or "").strip()
    if stored_owner_token and req_token and secrets.compare_digest(req_token, stored_owner_token):
        owner_view = copy.deepcopy(payload)
        owner_view["owner_token"] = None
        owner_view["is_public_masked"] = False
        return JSONResponse(owner_view)
    return JSONResponse(_mask_public_report(payload))


@app.get("/api/og/{scan_id}.png")
async def get_og_image(scan_id: str):
    found = rate_cache.get_report(scan_id)
    if not found:
        return JSONResponse({"detail": "Report not found"}, status_code=404)
    payload, _ = found
    png = _render_og_png(payload)
    return Response(content=png, media_type="image/png", headers={"Cache-Control": "public, max-age=3600"})


@app.get("/api/badge/{scan_id}.svg")
async def get_badge_svg(scan_id: str):
    found = rate_cache.get_report(scan_id)
    if not found:
        return JSONResponse({"detail": "Report not found"}, status_code=404)
    payload, _ = found
    svg = _render_badge_svg(payload)
    return Response(content=svg, media_type="image/svg+xml", headers={"Cache-Control": "no-cache"})


@app.get("/r/{scan_id}", response_class=HTMLResponse)
async def report_permalink_page(scan_id: str, request: Request):
    found = rate_cache.get_report(scan_id)
    if not found:
        return HTMLResponse("<!doctype html><html><body><h1>404 - 리포트를 찾을 수 없어.</h1></body></html>", status_code=404)
    payload, _ = found
    safe_payload = _mask_public_report(payload)
    verdict = safe_payload.get("verdict") or {}
    grade = str(verdict.get("grade") or "VERDICT")
    score = int(verdict.get("total_score") or 0)
    tier = str(verdict.get("benchmark_tier") or "바이브코딩 출시 판정")
    target = str(safe_payload.get("target_url") or "")
    origin = str(request.base_url).rstrip("/")
    og_title = html.escape(f"[{grade} · {score}점] {tier} — Anti-Hero", quote=True)
    og_desc = html.escape(f"{target} · 출시 전 실서비스 검문 리포트", quote=True)
    og_img = html.escape(f"{origin}/api/og/{scan_id}.png", quote=True)
    og_url = html.escape(f"{origin}/r/{scan_id}", quote=True)

    meta_block = (
        f'<meta property="og:type" content="website" />'
        f'<meta property="og:title" content="{og_title}" />'
        f'<meta property="og:description" content="{og_desc}" />'
        f'<meta property="og:image" content="{og_img}" />'
        f'<meta property="og:url" content="{og_url}" />'
        f'<meta name="twitter:card" content="summary_large_image" />'
        f'<meta name="twitter:title" content="{og_title}" />'
        f'<meta name="twitter:description" content="{og_desc}" />'
        f'<meta name="twitter:image" content="{og_img}" />'
    )

    index_file = _DIST_DIR / "index.html"
    if index_file.is_file():
        raw_html = index_file.read_text(encoding="utf-8")
        # Strip static template OG tags so per-scan OG tags are unambiguous
        cleaned = re.sub(r'<meta[^>]+property=["\']og:[^"\']+["\'][^>]*>\s*', "", raw_html, flags=re.IGNORECASE)
        cleaned = re.sub(r'<meta[^>]+name=["\']twitter:[^"\']+["\'][^>]*>\s*', "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"<title>.*?</title>", f"<title>{og_title}</title>", cleaned, count=1, flags=re.IGNORECASE | re.DOTALL)
        injected = cleaned.replace("</head>", f"  {meta_block}\n</head>", 1)
        return HTMLResponse(injected)

    return HTMLResponse(
        f"<!doctype html><html lang='ko'><head><meta charset='UTF-8' /><title>{og_title}</title>{meta_block}</head>"
        f"<body><div id='root'></div></body></html>"
    )


# --- Auth & Verified Showcase Board ---

_SESSION_COOKIE_NAME = "ah_session"
_SESSION_MAX_AGE = 14 * 86400


def _get_current_user(request: Request) -> Optional[dict]:
    tok = (request.cookies.get(_SESSION_COOKIE_NAME) or "").strip()
    if not tok:
        return None
    return showcase_store.get_user_by_session(tok)


def _set_session_cookie(resp: JSONResponse, token: str, request: Request) -> None:
    resp.set_cookie(
        key=_SESSION_COOKIE_NAME,
        value=token,
        max_age=_SESSION_MAX_AGE,
        httponly=True,
        samesite="lax",
        secure=(request.url.scheme == "https"),
        path="/",
    )


@app.post("/api/auth/register")
async def auth_register(req: AuthRegisterRequest, request: Request):
    try:
        user = showcase_store.register_user(req.email, req.password, req.nickname)
    except ValueError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=400)
    token = showcase_store.create_session(user["id"], ttl_sec=_SESSION_MAX_AGE)
    resp = JSONResponse({"user": UserPublic(**user).model_dump()})
    _set_session_cookie(resp, token, request)
    return resp


@app.post("/api/auth/login")
async def auth_login(req: AuthLoginRequest, request: Request):
    user = showcase_store.authenticate_user(req.email, req.password)
    if not user:
        return JSONResponse({"detail": "이메일 또는 비밀번호가 맞지 않아."}, status_code=401)
    token = showcase_store.create_session(user["id"], ttl_sec=_SESSION_MAX_AGE)
    resp = JSONResponse({"user": UserPublic(**user).model_dump()})
    _set_session_cookie(resp, token, request)
    return resp


@app.post("/api/auth/logout")
async def auth_logout(request: Request):
    tok = (request.cookies.get(_SESSION_COOKIE_NAME) or "").strip()
    if tok:
        showcase_store.delete_session(tok)
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(key=_SESSION_COOKIE_NAME, path="/")
    return resp


@app.get("/api/auth/me")
async def auth_me(request: Request):
    user = _get_current_user(request)
    if not user:
        return {"user": None}
    return {"user": UserPublic(**user).model_dump()}


@app.get("/api/showcase")
async def list_showcase(request: Request, category: str = "all", sort: str = "latest"):
    user = _get_current_user(request)
    viewer_id = user["id"] if user else None
    items = showcase_store.list_showcase(category=category, sort=sort, viewer_user_id=viewer_id)
    return {"items": items}


@app.post("/api/showcase")
async def publish_showcase_item(req: ShowcaseCreateRequest, request: Request):
    user = _get_current_user(request)
    if not user:
        return JSONResponse({"detail": "홍보 보드에 올리려면 먼저 로그인해줘."}, status_code=401)

    found = rate_cache.get_report_with_owner(req.scan_id.strip())
    if not found:
        return JSONResponse({"detail": "검문 리포트를 찾을 수 없어. 새로 검문한 뒤 등록해줘."}, status_code=404)

    payload, _, stored_owner_token = found
    target_url = str(payload.get("target_url") or "")
    if not target_url or target_url == DEMO_DISPLAY_URL:
        return JSONResponse({"detail": "데모 사이트는 쇼케이스에 등록할 수 없어."}, status_code=400)

    req_token = (req.owner_token or request.headers.get("x-owner-token") or "").strip()
    if not stored_owner_token or not req_token or not hmac.compare_digest(req_token, stored_owner_token):
        return JSONResponse(
            {"detail": "본인이 직접 검문한 리포트에서만 쇼케이스에 등록할 수 있어."},
            status_code=403,
        )

    verdict = payload.get("verdict") or {}
    grade = str(verdict.get("grade") or "DOA")
    total_score = int(verdict.get("total_score") or 0)
    if grade == "DOA" or total_score < 70:
        return JSONResponse(
            {"detail": f"현재 {total_score}점({grade})이야. 70점 이상 검문을 통과해야 쇼케이스에 올릴 수 있어."},
            status_code=400,
        )

    try:
        item = showcase_store.upsert_showcase_item(
            user_id=user["id"],
            scan_id=req.scan_id.strip(),
            target_url=target_url,
            github_url=payload.get("github_url"),
            category=req.category,
            name=req.name,
            pitch=req.pitch,
            grade=grade,
            total_score=total_score,
            benchmark_tier=str(verdict.get("benchmark_tier") or ""),
            detected_stack=list(payload.get("detected_stack") or []),
        )
    except PermissionError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=409)
    except ValueError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=400)

    return {"item": item}


@app.patch("/api/showcase/{item_id}")
async def update_showcase_item(item_id: int, req: ShowcaseUpdateRequest, request: Request):
    user = _get_current_user(request)
    if not user:
        return JSONResponse({"detail": "로그인이 필요해."}, status_code=401)
    try:
        item = showcase_store.update_showcase_item(
            item_id=item_id,
            user_id=user["id"],
            category=req.category,
            name=req.name,
            pitch=req.pitch,
        )
    except LookupError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=404)
    except PermissionError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=403)
    except ValueError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=400)
    return {"item": item}


@app.delete("/api/showcase/{item_id}")
async def delete_showcase_item(item_id: int, request: Request):
    admin_env = (os.getenv("ANTIHERO_ADMIN_KEY") or "").strip()
    admin_hdr = (request.headers.get("x-admin-key") or "").strip()
    is_admin = bool(admin_env and admin_hdr and hmac.compare_digest(admin_hdr, admin_env))
    user = _get_current_user(request)
    if not is_admin and not user:
        return JSONResponse({"detail": "로그인이 필요해."}, status_code=401)
    try:
        showcase_store.delete_showcase_item(item_id, user_id=user["id"] if user else None, is_admin=is_admin)
    except LookupError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=404)
    except PermissionError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=403)
    return {"ok": True}


@app.post("/api/showcase/{item_id}/upvote")
async def toggle_showcase_upvote(item_id: int, request: Request):
    user = _get_current_user(request)
    if not user:
        return JSONResponse({"detail": "응원을 누르려면 로그인해줘."}, status_code=401)
    try:
        count, upvoted = showcase_store.toggle_upvote(item_id, user["id"])
    except LookupError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=404)
    return {"item_id": item_id, "upvotes": count, "upvoted": upvoted}


# --- Built-in Buggy Demo Sandbox (/demo-target) ---

@app.get("/demo-target", response_class=HTMLResponse)
async def demo_target():
    return """<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>VibeShop — AI SaaS Demo</title>
  <meta property="og:title" content="VibeShop AI Checkout" />
  <meta property="og:image" content="/demo-assets/missing-og.png" />
  <style>
    body { margin: 0; font-family: sans-serif; background: #0f172a; color: #f8fafc; padding: 20px; }
    .ai-badge {
      display: inline-block; padding: 6px 14px; border-radius: 9999px;
      background: linear-gradient(90deg, rgb(99, 102, 241), rgb(168, 85, 247));
      font-size: 13px; margin-bottom: 16px;
    }
    .outer-card { background: #1e293b; border: 1px solid #334155; border-radius: 24px; padding: 20px; }
    .mid-card { background: #0f172a; border: 1px solid #475569; border-radius: 20px; padding: 16px; }
    .inner-card { background: #1e1b4b; border: 1px solid #6366f1; border-radius: 18px; padding: 16px; }
    .pricing-grid { width: 560px; display: flex; gap: 16px; margin-top: 16px; }
    .checkout-submit { background: #6366f1; color: white; border: 0; padding: 12px 20px; border-radius: 16px; cursor: pointer; }
    .tiny-btn { width: 28px; height: 22px; font-size: 10px; }
    .promo-modal {
      position: fixed; inset: 12% 10%; z-index: 50; background: #1e1b4b;
      border: 2px solid #a855f7; border-radius: 24px; padding: 24px;
    }
  </style>
</head>
<body>
  <div class="ai-badge">✨ AI Powered Next-Gen 🚀</div>
  <div class="outer-card">
    <div class="mid-card">
      <div class="inner-card">
        <h1>바이브코딩으로 만든 초고속 AI 결제 서비스입니다</h1>
        <p>방문자 수: <span>1240</span></p>
        <img src="/demo-assets/missing-thumb.png" alt="broken" />
        <img src="/demo-assets/hero-huge.png" alt="huge hero" width="200" />
        <form onsubmit="return false;">
          <textarea id="profile-bio" placeholder="한줄 소개 입력"></textarea>
          <button type="submit" class="checkout-submit">지금 바로 결제하기</button>
          <button type="button" class="tiny-btn">?</button>
        </form>
      </div>
    </div>
  </div>
  <section class="pricing-grid">
    <div>Pro Plan 29,000원</div>
    <div>Team Plan 99,000원</div>
  </section>
  <div class="promo-modal" id="promo-modal">
    <h2>🎉 지금 가입하면 50% 할인!</h2>
    <p>화면 전체를 덮는 웰컴 팝업입니다.</p>
  </div>
  <script src="/demo-assets/app.js"></script>
  <script>
    // LK-01: 4x duplicate API calls on mount
    for (let i = 0; i < 4; i++) {
      fetch('/demo-api/profile');
    }
    // CR-01: no debounce/disabled state on submit
    document.querySelector('.checkout-submit').addEventListener('click', () => {
      fetch('/demo-api/order', { method: 'POST', body: JSON.stringify({ item: 'pro' }) });
    });
    // CR-02: throws unhandled exception on long input
    document.getElementById('profile-bio').addEventListener('input', (e) => {
      if (e.target.value.length > 200) {
        const broken = null;
        broken.trim();
      }
    });
  </script>
</body>
</html>"""


@app.post("/demo-api/order")
async def demo_order():
    DEMO_STATS["order_hits"] += 1
    return JSONResponse({"ok": True, "order_hits": DEMO_STATS["order_hits"]})


@app.get("/demo-api/profile")
async def demo_profile():
    DEMO_STATS["profile_hits"] += 1
    return {"user": "vibe-coder", "plan": "free"}


@app.get("/demo-api/stats")
async def demo_stats():
    return DEMO_STATS


@app.get("/demo-assets/hero-huge.png")
async def demo_huge_png():
    return Response(content=_get_huge_png(), media_type="image/png")


@app.get("/demo-assets/app.js")
async def demo_app_js():
    js = (
        'window.__DEMO_CONFIG = { apiKey: "sk-test-antihero9999999999999999" };\n'
        "//# sourceMappingURL=app.js.map\n"
    )
    return Response(content=js, media_type="application/javascript")


@app.get("/demo-assets/app.js.map")
async def demo_app_js_map():
    return JSONResponse({"version": 3, "file": "app.js", "sources": ["src/App.tsx"], "mappings": "AAAA"})


# Serve built React SPA if frontend/dist exists
_DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if _DIST_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=_DIST_DIR / "assets"), name="assets")
    if (_DIST_DIR / "mascot").is_dir():
        app.mount("/mascot", StaticFiles(directory=_DIST_DIR / "mascot"), name="mascot")

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str):
        candidate = _DIST_DIR / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(_DIST_DIR / "index.html")
