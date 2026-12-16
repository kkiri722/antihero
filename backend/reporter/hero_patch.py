import asyncio
import json
import os
from pathlib import Path
from typing import Optional

from backend.models import CheckFinding, HeroTurn, ModulesResult, Verdict

SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
_BACKEND_DIR = Path(__file__).resolve().parents[1]
_DEFAULT_ENV_PATHS = (_BACKEND_DIR / ".env", _BACKEND_DIR.parent / ".env")


def _load_dotenv(paths: tuple[Path, ...] = _DEFAULT_ENV_PATHS) -> None:
    """Load KEY=VALUE pairs from .env files without overriding process env vars."""
    for env_path in paths:
        if not env_path.is_file():
            continue
        for raw in env_path.read_text(encoding="utf-8-sig").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            if key.startswith("export "):
                key = key[7:].strip()
            val = val.strip()
            if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
                val = val[1:-1]
            if key:
                os.environ.setdefault(key, val)


def _get_gemini_model() -> str:
    return (os.getenv("GEMINI_MODEL") or "").strip() or DEFAULT_GEMINI_MODEL


_load_dotenv()


def _collect_failed(
    modules: ModulesResult,
    include_repo: bool = False,
    axes: tuple[str, ...] = ("release", "hygiene", "slop"),
) -> list[CheckFinding]:
    all_items = modules.crash + modules.leak + modules.bounce + modules.slop
    if include_repo:
        all_items = all_items + modules.repo
    failed = [f for f in all_items if not f.passed and f.axis in axes]
    failed.sort(key=lambda f: SEVERITY_ORDER.get(f.severity, 9))
    return failed


def _build_stage1_guardrail(protected_assets: Optional[list[str]] = None) -> str:
    protected = list(protected_assets or [])
    protected_text = ", ".join(protected) if protected else "운영 모델(.cbm/.pkl/.csv)·Dockerfile·.github/workflows/**·migrations/**"
    return (
        "[0. 절대 안전 가드레일 — 모든 작업보다 우선 적용]\n"
        "- 영구 삭제·파괴 명령 금지: rm, rm -rf, unlink, find -delete, git clean, git reset --hard 절대 실행 금지.\n"
        f"- 보호 자산(DO_NOT_TOUCH): {protected_text} 파일은 절대 삭제·이동·임의 분할하지 마.\n"
        "- Scope Lock: 아래 [필수 수정 항목]만 최소 diff로 수정하고, 요청 없는 고아 파일 정리/대형 파일 분할은 하지 마.\n"
        "- 선(先) 계획 보고: 코드 수정 전 대상 파일·변경 요약·기존 기능 영향 여부를 5줄 이내로 먼저 제시해.\n"
    )


def _build_stage2_cleanup_prompt(
    target_url: str,
    modules: ModulesResult,
    protected_assets: Optional[list[str]] = None,
) -> Optional[str]:
    hygiene_failed = [
        f for f in (modules.crash + modules.leak + modules.bounce + modules.repo)
        if not f.passed and f.axis == "hygiene"
    ]
    if not hygiene_failed:
        return None
    protected = list(protected_assets or [])
    protected_text = ", ".join(protected) if protected else "운영 모델/DB·Dockerfile·.github/workflows/**·migrations/**"
    items = []
    for idx, f in enumerate(hygiene_failed, start=1):
        loc = f" (`{f.evidence_selector}`)" if f.evidence_selector else ""
        items.append(f"{idx}. [{f.code}] {f.title}{loc}: {f.detail}")
    return (
        f"[Anti-Hero 2단계: 선택적 코드 정리 조사 (출시 등급 무관 · 0 LLM 토큰)]\n"
        f"대상 URL: `{target_url}`\n\n"
        "[절대 안전 규칙]\n"
        "- 즉시 `rm` / 영구 삭제 금지! 운영 파일 오탐 방지를 위해 반드시 아래 절차를 순서대로 밟아.\n"
        f"- 보호 자산(DO_NOT_TOUCH): {protected_text}\n\n"
        "1단계 (전수 조사 보고): 아래 후보 각각에 대해 코드 import뿐 아니라 동적 문자열 경로, Dockerfile, .github/workflows, CLI 실행 여부를 `git grep`으로 전수 조사해 `[안전 격리 가능 / 보존 필수]` 표를 먼저 출력하고 사용자 승인을 기다려.\n"
        "2단계 (소프트 삭제만 허용): 사용자가 승인한 파일만 `rm` 대신 `_trash_quarantine/YYYYMMDD/` 폴더로 `git mv` 이동해.\n"
        "3단계 (빌드 검증): 이동 직후 `npm run build` 및 `pytest`를 실행해 에러가 나면 즉시 `git mv`로 원복해.\n\n"
        "[정리 검토 후보]\n" + "\n".join(items)
    )


def build_fallback_hero_turn(
    target_url: str,
    verdict: Verdict,
    modules: ModulesResult,
    detected_stack: Optional[list[str]] = None,
    protected_assets: Optional[list[str]] = None,
) -> HeroTurn:
    release_failed = _collect_failed(modules, include_repo=True, axes=("release",))
    slop_failed = _collect_failed(modules, include_repo=False, axes=("slop",))
    critical_and_warn = [f for f in release_failed if f.severity in ("critical", "warning")]
    cleanup_prompt = _build_stage2_cleanup_prompt(target_url, modules, protected_assets=protected_assets)

    if not critical_and_warn:
        if verdict.hygiene_issue_count > 0:
            briefing = [
                "실서비스 크래시나 시크릿 유출은 안 잡혔어.",
                f"다만 레포 안쪽에 정리해볼 만한 코드 군살 {verdict.hygiene_issue_count}건이 보여 (배포는 가능).",
                "급한 불은 없으니 여유 있을 때 아래 2단계 정리 조사 프롬프트만 참고해.",
            ]
        else:
            briefing = [
                "치명적인 크래시나 요금 누수 패턴은 안 잡혔어.",
                "최소한 배포 버튼 누르자마자 서버비 폭탄 맞을 구멍은 막아놨네.",
                f"참고로 AI 티 지수는 {verdict.slop_score}%야. 촌스럽지만 않으면 그대로 오픈해.",
            ]
        prompt = (
            f"대상 URL({target_url})의 실서비스 검문은 통과했습니다 (AI 티 지수 {verdict.slop_score}%).\n"
            "아래 사소한 디자인/타이포 개선 항목만 선택적으로 다듬어줘:\n"
            + ("\n".join(f"- [{f.code}] {f.title}: {f.detail}" for f in slop_failed) or "- 추가 필수 수정 항목 없음")
        )
        return HeroTurn(briefing_lines=briefing, agent_fix_prompt=prompt, cleanup_fix_prompt=cleanup_prompt)

    core_items = [f for f in (modules.crash + modules.leak + modules.bounce + modules.repo) if f.axis == "release"]
    total_core = len(core_items)
    passed_core = sum(1 for f in core_items if f.passed)

    top = critical_and_warn[0]
    extra_cnt = len(critical_and_warn) - 1
    extra_suffix = f" 외 {extra_cnt}건" if extra_cnt > 0 else ""
    line1 = f"[{top.code}] {top.title} — {top.metric or top.title}{extra_suffix}."

    waste = verdict.estimated_waste_per_1k_visitors
    if top.code in ("LK-03", "LK-04", "LK-05"):
        line2 = "봇이 배포 10분 만에 키를 긁어가서 내일 아침 요금 폭탄·계정 탈취로 돌아온다."
    elif top.code == "LK-06":
        line2 = "외부 사이트가 내 화면을 투명 프레임으로 덮는 클릭재킹이나 브라우저 오작동에 무방비야."
    elif top.code == "CR-03" and top.severity == "warning":
        line2 = "카톡·디스코드·X에 링크를 공유해도 썸네일이 깨져 보여 첫인상에서 클릭률이 깎인다."
    elif top.code in ("CR-01", "CR-02", "CR-03", "CR-04", "CR-05"):
        line2 = "이 상태 그대로 열면 첫 유저 10명 안에 버튼 먹통·중복 요청·화면 깨짐 제보가 터진다."
    elif top.code == "GH-01":
        line2 = "GitHub 퍼블릭 레포에 비밀 키나 .env가 올라가 있어서 봇이 바로 긁어갈 상태야."
    elif top.code == "LK-11":
        line2 = "Next.js Server Action에 로그인 세션 검증이 빠져 있어서 외부 요청 한 번이면 DB가 변경돼."
    elif top.code == "GH-06":
        line2 = "패키지에 알려진 치명 CVE나 오타 악성 패키지 위험이 들어있어. 즉시 버전 업·교체가 필요해."
    elif top.code.startswith("GH-"):
        line2 = "배포 화면 말고 소스코드 안쪽에 안 쓰는 파일·잔재물·위험 패턴이 그대로 쌓여 있어."
    elif waste.extra_api_calls > 0 or waste.wasted_bandwidth_gb > 0:
        line2 = f"방문자 1,000명만 와도 API +{waste.extra_api_calls:,}회 · 트래픽 {waste.wasted_bandwidth_gb}GB가 그대로 새어나가."
    else:
        line2 = "모바일이나 느린 망에서 들어온 유저는 3초 안에 뒤로가기 누르고 다 떠난다."

    line3 = (
        f"핵심 검사 {passed_core}/{total_core}개는 통과했고 AI 티 지수는 {verdict.slop_score}%야. "
        "아래 프롬프트 그대로 복붙해서 먼저 막아."
    )
    lines = [line1, line2, line3]

    must_fix = [f for f in release_failed if f.severity in ("critical", "warning")]

    must_lines: list[str] = []
    for idx, f in enumerate(must_fix, start=1):
        sel_hint = f" (대상: `{f.evidence_selector}`)" if f.evidence_selector else ""
        must_lines.append(f"{idx}. [{f.code} · {f.severity.upper()}] {f.title}{sel_hint}: {f.detail}")

    check_hints = {
        "CR-01": "버튼 클릭 후 pending 동안 disabled/로딩 잠금으로 중복 요청 차단 확인",
        "CR-02": "입력 길이/특수문자 처리 및 런타임 예외·콘솔 에러 없음 확인",
        "CR-03": "깨진 1st-party 에셋 및 og:title/og:image(image/*) 정상 응답 확인",
        "CR-04": "프로덕션 에러 응답에서 스택 트레이스/DB 에러 메시지 제거 확인",
        "CR-05": "정상 값 입력·제출과 위젯 조작 시 NaN/무반응 없이 정상 동작 확인",
        "LK-01": "초기 로드 시 중복 API 호출 제거 확인",
        "LK-02": "1MB 초과 이미지 압축/리사이징 및 초기 전송량 5MB 이하 확인",
        "LK-03": "노출된 키 폐기·재발급 및 프로덕션 소스맵(.js.map) 비공개 확인",
        "LK-04": "웹 서버/호스팅에서 /.env 및 /.git/* 경로 접근 즉시 차단 확인 + 노출 키 재발급",
        "LK-05": "dangerouslyAllowBrowser 제거 및 서버 전용 키를 __NEXT_DATA__/RSC 직렬화에서 제외 확인",
        "LK-06": "보안 헤더(X-Content-Type-Options, X-Frame-Options/CSP, HSTS) 및 인증 쿠키 HttpOnly/Secure 설정 확인",
        "BN-01": "390px 모바일 뷰포트 가로 넘침 제거 및 24px+ 터치 타깃 확인",
        "BN-02": "첫 화면을 가리는 고정 모달 축소 또는 지연/해제 확인",
        "BN-03": "초기 렌더링(FCP ≤ 3초) 또는 스켈레톤 UI 노출 확인",
        "GH-01": "커밋된 .env 및 노출 시크릿 폐기·재발급 후 .gitignore 추가 확인",
        "GH-02": "커밋된 빌드·백업 쓰레기 및 미사용 고아 파일 정리 확인",
        "GH-03": "package.json 미사용 의존성 제거 및 민감 console.log 출력 차단 확인",
        "GH-04": "프로덕션 코드 내 더미(Lorem ipsum) 제거 및 로컬 주소 정리 확인",
        "GH-05": "과대 단일 파일 분리 및 dangerouslyAllowBrowser/dangerouslySetInnerHTML 제거 확인",
        "LK-07": "모든 public 테이블에 ENABLE ROW LEVEL SECURITY 및 최소 권한 정책 적용 확인",
        "LK-08": "LLM API 라우트 인증·Rate Limit 추가 및 useEffect 의존성 배열 점검",
        "LK-09": "클라이언트 관리자 권한 변경 제거 및 서버 세션 인증 가드 적용 확인",
        "LK-10": "PG 시크릿 키 폐기/서버 분리, 상용 라이브 키 교체 및 서버 승인(/v1/payments/confirm) 확인",
        "BN-04": "OS 다크모드(prefers-color-scheme: dark) 전환 시 글자·배경 대비 확인",
        "GR-01": "JS 미실행 원본 HTML의 og:title/og:image(https://, 1MB 이하) 정상 노출 확인",
        "GR-02": "robots.txt Disallow:/ 해제, noindex 제거 및 404 상태 코드 확인",
        "LG-01": "개인정보처리방침/이용약관 링크 연결 및 마케팅 선택 동의 분리 확인",
        "LK-11": "모든 변경 'use server' 액션 상단에서 auth()/getUser()로 세션 검증 후 401/throw 차단 확인",
        "GH-06": "취약 패키지 안전 버전 업그레이드(npm audit/pip-audit) 및 오타 패키지 제거 확인",
    }
    dynamic_checks = "\n".join(
        f"- {check_hints[f.code]}" for f in must_fix if f.code in check_hints
    )

    stack_str = ", ".join(detected_stack) if detected_stack else "미감지"
    stack_hints: list[str] = []
    if detected_stack:
        if "Next.js" in detected_stack and any(f.code in ("LK-05", "LK-06") for f in must_fix):
            stack_hints.append("- Next.js: `next.config.ts`의 `headers()`와 Server Component props 필터링 점검")
        if "Vercel" in detected_stack and any(f.code == "LK-06" for f in must_fix):
            stack_hints.append("- Vercel: `vercel.json` headers 규칙으로 전역 보안 헤더 적용 가능")
        if "Supabase" in detected_stack and any(f.code in ("LK-03", "LK-05") for f in must_fix):
            stack_hints.append("- Supabase: `sb_secret_`/`service_role` 키는 서버(Route Handler/Edge Function)에서만 사용")

    dropin_block = _build_dropin_snippets(must_fix, detected_stack or [])

    rotation_note = ""
    if any(f.code in ("LK-03", "LK-04", "LK-05", "LK-10", "GH-01") for f in must_fix):
        rotation_note = "\n[긴급] 코드에서 키를 지우기 전에 노출된 API 키·시크릿을 먼저 폐기/재발급(Rotation)하세요.\n"

    safety_note = ""
    if any(f.code in ("GH-02", "GH-05") for f in must_fix):
        safety_note = (
            "\n[안전 원칙] 파일 삭제·분리 전 반드시 전체 참조(import, 파일명 문자열, 배포 워크플로우)를 "
            "확인하고, 운영에서 참조 중인 모델·데이터·설정 파일은 절대 삭제하지 마.\n"
        )

    stack_hint_block = ("\n" + "\n".join(stack_hints)) if stack_hints else ""
    guardrail = _build_stage1_guardrail(protected_assets)
    prompt = (
        f"[Anti-Hero 1단계: 실서비스 위험(축 A) 긴급 수정 전용]\n"
        f"대상 URL: `{target_url}`\n"
        f"감지된 스택: {stack_str}\n"
        f"진단 등급: {verdict.grade} ({verdict.benchmark_tier})\n"
        f"{rotation_note}\n"
        f"{guardrail}\n"
        "1. 아래 필수 결함만 최소 변경으로 수정해:\n\n"
        + "\n".join(must_lines)
        + stack_hint_block
        + dropin_block
        + "\n\n2. 수정 후 회귀 검증 (빌드/테스트 통과 + git status로 보호 자산 무결성 확인):\n"
        + dynamic_checks
    )
    return HeroTurn(briefing_lines=lines, agent_fix_prompt=prompt, cleanup_fix_prompt=cleanup_prompt)


def _build_dropin_snippets(must_fix: list[CheckFinding], detected_stack: list[str]) -> str:
    """Provide minimal stack-tailored drop-in templates for high-frequency failures."""
    codes = {f.code for f in must_fix}
    stack_low = " ".join(detected_stack).lower()
    blocks: list[str] = []

    if "LK-06" in codes:
        if "next.js" in stack_low:
            blocks.append(
                "[참고 스니펫 — next.config.ts 보안 헤더]\n"
                "async headers() { return [{ source: '/(.*)', headers: ["
                "{ key: 'X-Content-Type-Options', value: 'nosniff' }, "
                "{ key: 'X-Frame-Options', value: 'DENY' }, "
                "{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }, "
                "{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }"
                "] }]; }"
            )
        elif "vercel" in stack_low or not stack_low:
            blocks.append(
                "[참고 스니펫 — vercel.json 보안 헤더]\n"
                '{"headers":[{"source":"/(.*)","headers":[{"key":"X-Content-Type-Options","value":"nosniff"},{"key":"X-Frame-Options","value":"DENY"}]}]}'
            )

    if "LK-07" in codes:
        blocks.append(
            "[참고 스니펫 — Supabase RLS 정책 (user_metadata 사용 금지)]\n"
            "ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;\n"
            "CREATE POLICY \"owner_only\" ON public.<table_name> FOR ALL TO authenticated "
            "USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);\n"
            "-- 관리자 판별은 app_metadata 또는 별도 server-side role 테이블 사용"
        )

    if "LK-11" in codes:
        blocks.append(
            "[참고 스니펫 — Next.js 'use server' 액션 세션 가드]\n"
            "const { data: { user } } = await supabase.auth.getUser();\n"
            "if (!user) throw new Error('Unauthorized');"
        )

    if "LG-01" in codes:
        blocks.append(
            "[참고 스니펫 — 개인정보 링크 + 선택 마케팅 동의]\n"
            '<label><input type="checkbox" name="marketing_opt_in" /> [선택] 혜택 알림 수신 동의</label>\n'
            '<a href="/privacy" target="_blank" rel="noopener">개인정보처리방침</a>'
        )

    return ("\n\n" + "\n\n".join(blocks)) if blocks else ""


def _call_gemini_sync(fact_json: str) -> Optional[HeroTurn]:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        return None
    from google import genai

    client = genai.Client(api_key=api_key)
    prompt = (
        "너는 '코리안 안티히어로 꼬마 저승사자'야. 과장된 친절 없이 반말·시니컬한 팩폭 톤으로 말해.\n"
        "아래 12대 검수 판정 JSON 팩트만 보고 JSON으로 응답해:\n"
        '{"briefing_lines": ["줄1", "줄2", "줄3"], "agent_fix_prompt": "Cursor/Antigravity용 수정 지시서"}\n'
        "규칙:\n"
        "1. briefing_lines는 정확히 3개의 짧은 한국어 팩폭 문장.\n"
        "2. agent_fix_prompt는 발견된 코드·셀렉터·엔드포인트를 우선순위대로 정리한 복붙용 프롬프트.\n"
        "3. JSON에 없는 사실을 지어내지 마.\n\n"
        f"FACTS_JSON:\n{fact_json}"
    )
    resp = client.models.generate_content(
        model=_get_gemini_model(),
        contents=prompt,
        config={"response_mime_type": "application/json"},
    )
    data = json.loads(resp.text)
    lines = data.get("briefing_lines")
    fix_prompt = data.get("agent_fix_prompt")
    if (
        isinstance(lines, list)
        and len(lines) == 3
        and all(isinstance(x, str) and x.strip() for x in lines)
        and isinstance(fix_prompt, str)
        and fix_prompt.strip()
    ):
        return HeroTurn(briefing_lines=lines, agent_fix_prompt=fix_prompt.strip())
    return None


def _append_repo_prompt_deterministically(
    turn: HeroTurn,
    target_url: str,
    modules: ModulesResult,
    protected_assets: Optional[list[str]] = None,
) -> HeroTurn:
    """Wrap Stage 1 prompt with safety guardrails and attach Stage 2 cleanup prompt at 0 LLM tokens."""
    release_repo = [f for f in modules.repo if not f.passed and f.axis == "release"]
    guardrail = _build_stage1_guardrail(protected_assets)
    fix_prompt = f"{guardrail}\n{turn.agent_fix_prompt}"
    if release_repo:
        lines = ["\n\n[정밀 검사 — GitHub 실서비스 위험 수정 (0 LLM 토큰 정적 분석)]"]
        for f in release_repo:
            loc = f" (`{f.evidence_selector}`)" if f.evidence_selector else ""
            lines.append(f"- [{f.code} · {f.severity.upper()}] {f.title}{loc}: {f.detail}")
        fix_prompt = fix_prompt + "\n".join(lines)

    cleanup_prompt = _build_stage2_cleanup_prompt(target_url, modules, protected_assets=protected_assets)
    return HeroTurn(
        briefing_lines=turn.briefing_lines,
        agent_fix_prompt=fix_prompt,
        cleanup_fix_prompt=cleanup_prompt,
    )


async def generate_hero_turn(
    target_url: str,
    verdict: Verdict,
    modules: ModulesResult,
    detected_stack: Optional[list[str]] = None,
    protected_assets: Optional[list[str]] = None,
) -> HeroTurn:
    if os.getenv("GEMINI_API_KEY"):
        facts = {
            "target_url": target_url,
            "detected_stack": detected_stack or [],
            "verdict": verdict.model_dump(),
            "failed_findings": [
                f.model_dump(exclude={"screenshot_b64"})
                for f in _collect_failed(modules, include_repo=False, axes=("release", "slop"))
            ],
        }
        try:
            res = await asyncio.wait_for(
                asyncio.to_thread(_call_gemini_sync, json.dumps(facts, ensure_ascii=False)),
                timeout=8.0,
            )
            if res is not None:
                return _append_repo_prompt_deterministically(
                    res, target_url, modules, protected_assets=protected_assets
                )
        except Exception:
            pass

    return build_fallback_hero_turn(
        target_url,
        verdict,
        modules,
        detected_stack=detected_stack,
        protected_assets=protected_assets,
    )
