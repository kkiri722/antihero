import asyncio
import json
import os
from typing import Optional

from backend.models import CheckFinding, HeroTurn, ModulesResult, Verdict

SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}


def _collect_failed(modules: ModulesResult) -> list[CheckFinding]:
    all_items = modules.crash + modules.leak + modules.bounce + modules.slop
    failed = [f for f in all_items if not f.passed]
    failed.sort(key=lambda f: SEVERITY_ORDER.get(f.severity, 9))
    return failed


def build_fallback_hero_turn(
    target_url: str,
    verdict: Verdict,
    modules: ModulesResult,
    detected_stack: Optional[list[str]] = None,
) -> HeroTurn:
    failed = _collect_failed(modules)
    critical_and_warn = [f for f in failed if f.severity in ("critical", "warning")]

    if not critical_and_warn:
        briefing = [
            "치명적인 크래시나 요금 누수 패턴은 안 잡혔어.",
            "최소한 배포 버튼 누르자마자 서버비 폭탄 맞을 구멍은 막아놨네.",
            f"참고로 AI 티 지수는 {verdict.slop_score}%야. 촌스럽지만 않으면 그대로 오픈해.",
        ]
        prompt = (
            f"대상 URL({target_url})의 생존 검문은 통과했습니다 (AI 티 지수 {verdict.slop_score}%).\n"
            "아래 사소한 디자인/타이포 개선 항목만 선택적으로 다듬어줘:\n"
            + ("\n".join(f"- [{f.code}] {f.title}: {f.detail}" for f in failed) or "- 추가 필수 수정 항목 없음")
        )
        return HeroTurn(briefing_lines=briefing, agent_fix_prompt=prompt)

    core_items = modules.crash + modules.leak + modules.bounce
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
    elif waste.extra_api_calls > 0 or waste.wasted_bandwidth_gb > 0:
        line2 = f"방문자 1,000명만 와도 API +{waste.extra_api_calls:,}회 · 트래픽 {waste.wasted_bandwidth_gb}GB가 그대로 새어나가."
    else:
        line2 = "모바일이나 느린 망에서 들어온 유저는 3초 안에 뒤로가기 누르고 다 떠난다."

    line3 = (
        f"핵심 검사 {passed_core}/{total_core}개는 통과했고 AI 티 지수는 {verdict.slop_score}%야. "
        "아래 프롬프트 그대로 복붙해서 먼저 막아."
    )
    lines = [line1, line2, line3]

    must_fix = [f for f in failed if f.severity in ("critical", "warning")]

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

    rotation_note = ""
    if any(f.code in ("LK-03", "LK-04", "LK-05") for f in must_fix):
        rotation_note = "\n[긴급] 코드에서 키를 지우기 전에 노출된 API 키·시크릿을 먼저 폐기/재발급(Rotation)하세요.\n"

    stack_hint_block = ("\n" + "\n".join(stack_hints)) if stack_hints else ""
    prompt = (
        f"대상 URL: `{target_url}`\n"
        f"감지된 스택: {stack_str}\n"
        f"진단 등급: {verdict.grade}\n"
        f"{rotation_note}\n"
        "아래 필수 결함만 최소 변경으로 수정하고, 관련 없는 파일 리팩토링은 하지 마:\n\n"
        + "\n".join(must_lines)
        + stack_hint_block
        + "\n\n수정 후 아래 항목과 프로덕션 빌드(npm run build 등) 통과를 검증해줘:\n"
        + dynamic_checks
    )
    return HeroTurn(briefing_lines=lines, agent_fix_prompt=prompt)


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
        model="gemini-2.5-flash",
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


async def generate_hero_turn(
    target_url: str,
    verdict: Verdict,
    modules: ModulesResult,
    detected_stack: Optional[list[str]] = None,
) -> HeroTurn:
    if os.getenv("GEMINI_API_KEY"):
        facts = {
            "target_url": target_url,
            "detected_stack": detected_stack or [],
            "verdict": verdict.model_dump(),
            "failed_findings": [
                f.model_dump(exclude={"screenshot_b64"})
                for f in _collect_failed(modules)
            ],
        }
        try:
            res = await asyncio.wait_for(
                asyncio.to_thread(_call_gemini_sync, json.dumps(facts, ensure_ascii=False)),
                timeout=8.0,
            )
            if res is not None:
                return res
        except Exception:
            pass

    return build_fallback_hero_turn(target_url, verdict, modules, detected_stack=detected_stack)
