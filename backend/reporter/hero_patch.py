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


def build_fallback_hero_turn(target_url: str, verdict: Verdict, modules: ModulesResult) -> HeroTurn:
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

    lines: list[str] = []
    for f in critical_and_warn[:2]:
        lines.append(f"[{f.code}] {f.title} — {f.detail}")

    waste = verdict.estimated_waste_per_1k_visitors
    if waste.extra_api_calls > 0 or waste.wasted_bandwidth_gb > 0:
        lines.append(
            f"방문자 1,000명만 와도 API +{waste.extra_api_calls:,}회 · 트래픽 {waste.wasted_bandwidth_gb}GB가 공중분해돼."
        )
    if len(lines) < 3 and len(critical_and_warn) >= 3:
        f3 = critical_and_warn[2]
        lines.append(f"[{f3.code}] {f3.title} — {f3.detail}")
    if len(lines) < 3:
        lines.append("이 상태 그대로 열면 첫 유저 10명 안에 무조건 장애 제보 들어온다. 위 결함부터 막고 배포해.")

    fix_steps: list[str] = []
    for idx, f in enumerate(failed, start=1):
        sel_hint = f" (대상: `{f.evidence_selector}`)" if f.evidence_selector else ""
        fix_steps.append(f"{idx}. [{f.code} · {f.severity.upper()}] {f.title}{sel_hint}: {f.detail}")

    prompt = (
        f"다음은 `{target_url}` 사전 검문(등급: {verdict.grade})에서 적발된 결함 목록이야. "
        "우선순위대로 코드에 직접 수정 반영해줘:\n\n"
        + "\n".join(fix_steps)
        + "\n\n수정 시 기존 동작을 깨뜨리지 말고, 중복 요청 방지(disabled/debounce), 입력 길이 및 word-break 처리, 모바일 390px 가로 넘침 제거를 확인해줘."
    )
    return HeroTurn(briefing_lines=lines[:3], agent_fix_prompt=prompt)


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


async def generate_hero_turn(target_url: str, verdict: Verdict, modules: ModulesResult) -> HeroTurn:
    if os.getenv("GEMINI_API_KEY"):
        facts = {
            "target_url": target_url,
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

    return build_fallback_hero_turn(target_url, verdict, modules)
