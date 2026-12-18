import asyncio
from collections import OrderedDict
import hashlib
import json
import logging
import os
from pathlib import Path
import re
import time
from typing import Any, Optional

from backend.models import CheckFinding, HeroTurn, ModulesResult, Verdict

logger = logging.getLogger(__name__)

SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_OPENAI_MODEL = "gpt-4.1-mini"
_BACKEND_DIR = Path(__file__).resolve().parents[1]
_DEFAULT_ENV_PATHS = (_BACKEND_DIR / ".env", _BACKEND_DIR.parent / ".env")

_COPY_CACHE: OrderedDict[str, tuple[Optional[str], list[str]]] = OrderedDict()
_COPY_CACHE_MAX = 128
_GEMINI_COOLDOWN_UNTIL: float = 0.0
_OPENAI_COOLDOWN_UNTIL: float = 0.0
_COOLDOWN_SECONDS: float = 60.0
_GENAI_CLIENT_CACHE: Optional[tuple[str, Any]] = None
_INTERNAL_CODE_RE = re.compile(r"\b(?:CR|LK|BN|SL|GH|GR|LG)-\d{2}\b")

_CATEGORY_LABELS = {
    "CR": "기능·크래시",
    "LK": "보안·누수",
    "BN": "모바일·UX",
    "GR": "검색·성장",
    "LG": "약관·법무",
    "GH": "소스코드",
    "SL": "디자인·개성",
}

_CHECK_HINTS = {
    "CR-01": "버튼 클릭 후 pending 동안 disabled/로딩 잠금으로 중복 요청 차단 확인",
    "CR-02": "입력 길이/특수문자 처리 및 런타임 예외·콘솔 에러 없음 확인",
    "CR-03": "깨진 1st-party 에셋 및 og:title/og:image(image/*) 정상 응답 확인",
    "CR-04": "프로덕션 에러 응답에서 스택 트레이스/DB 에러 메시지 제거 확인",
    "CR-05": "정상 값 입력·제출과 위젯 조작 시 NaN/무반응 없이 정상 동작 확인",
    "CR-06": "빠른 연속 클릭·다중 위젯 조작 시 React ErrorBoundary 및 null 안전 가드 동작 확인",
    "LK-01": "초기 로드 시 중복 API 호출 제거 확인",
    "LK-02": "1MB 초과 이미지 압축/리사이징 및 초기 전송량 5MB 이하 확인",
    "LK-03": "노출된 키 폐기·재발급 및 프로덕션 소스맵(.js.map) 비공개 확인",
    "LK-04": "웹 서버/호스팅에서 /.env 및 /.git/* 경로 접근 즉시 차단 확인 + 노출 키 재발급",
    "LK-05": "dangerouslyAllowBrowser 제거 및 서버 전용 키를 __NEXT_DATA__/RSC 직렬화에서 제외 확인",
    "LK-06": "보안 헤더(X-Content-Type-Options, X-Frame-Options/CSP, HSTS) 및 인증 쿠키 HttpOnly/Secure 설정 확인",
    "LK-07": "모든 public 테이블에 ENABLE ROW LEVEL SECURITY 및 최소 권한 정책 적용 확인",
    "LK-08": "LLM API 라우트 인증·Rate Limit 추가 및 useEffect 의존성 배열 점검",
    "LK-09": "클라이언트 관리자 권한 변경 제거 및 서버 세션 인증 가드 적용 확인",
    "LK-10": "PG 시크릿 키 폐기/서버 분리, 상용 라이브 키 교체 및 서버 승인(/v1/payments/confirm) 확인",
    "LK-11": "모든 변경 'use server' 액션 상단에서 auth()/getUser()로 세션 검증 후 401/throw 차단 확인",
    "BN-01": "390px 모바일 뷰포트 가로 넘침 제거 및 24px+ 터치 타깃·햄버거 메뉴 동작 확인",
    "BN-02": "첫 화면을 가리는 고정 모달 축소 또는 Escape/백드롭 닫기 동작 확인",
    "BN-03": "초기 렌더링(FCP ≤ 3초) 또는 스켈레톤 UI 노출 확인",
    "BN-04": "OS 다크모드(prefers-color-scheme: dark) 전환 시 글자·배경 대비 확인",
    "GR-01": "JS 미실행 원본 HTML의 og:title/og:image(https://, 1MB 이하) 정상 노출 확인",
    "GR-02": "robots.txt Disallow:/ 해제, noindex 제거 및 404 상태 코드 확인",
    "LG-01": "개인정보처리방침/이용약관 링크 연결 및 마케팅 선택 동의 분리 확인",
    "GH-01": "커밋된 .env 및 노출 시크릿 폐기·재발급 후 .gitignore 추가 확인",
    "GH-02": "커밋된 빌드·백업 쓰레기 및 미사용 고아 파일 정리 확인",
    "GH-03": "package.json 미사용 의존성 제거 및 민감 console.log 출력 차단 확인",
    "GH-04": "프로덕션 코드 내 더미(Lorem ipsum) 제거 및 로컬 주소 정리 확인",
    "GH-05": "과대 단일 파일 분리 및 dangerouslyAllowBrowser/dangerouslySetInnerHTML 제거 확인",
    "GH-06": "취약 패키지 안전 버전 업그레이드(npm audit/pip-audit) 및 오타 패키지 제거 확인",
}

_FIX_GUIDES = {
    "CR-01": "제출 핸들러에 loading/isSubmitting 상태를 두고 요청 중 버튼을 disabled 처리하거나 AbortController/디바운스를 적용하세요.",
    "CR-02": "입력값 길이 상한(maxLength)과 trim/null 체크를 넣고 경계 조건에서 예외가 전파되지 않게 try/catch와 유효성 검사를 추가하세요.",
    "CR-03": "4xx/5xx가 난 정적 에셋 경로·확장자 오타를 수정하고, 동적 이미지는 fallback 이미지를 연결하세요.",
    "CR-04": "프로덕션 에러 응답에서 stack, SQL, 내부 경로를 제거하고 고정 사용자 메시지만 반환하도록 에러 미들웨어를 감싸세요.",
    "CR-05": "숫자/날짜 계산 전 NaN/undefined 가드를 추가하고, 폼 제출·탭 전환·상세 모달 핸들러가 실제 상태 변경과 연결되도록 수정하세요.",
    "CR-06": "빈 데이터·빠른 연타 시 optional chaining(`?.`) 및 기본값을 적용하고 최상위 또는 위젯 단위에 ErrorBoundary를 배치하세요.",
    "LK-01": "useEffect 의존성 배열 누락이나 StrictMode 외 중복 마운트 호출을 점검하고 React Query/SWR/캐시 또는 단일 fetch로 합치세요.",
    "LK-02": "1MB 이상 이미지는 WebP/AVIF 변환·리사이징하고 라우트/차트 라이브러리는 dynamic import로 코드 분할하세요.",
    "LK-03": "프론트엔드 번들/소스맵에 포함된 비밀 키를 즉시 폐기·재발급하고 서버 프록시로 이동한 뒤 프로덕션 sourcemap 업로드를 비활성화하세요.",
    "LK-04": "호스팅/웹서버 설정에서 `/.env*` 및 `/.git*` 접근을 403/404 차단하고 노출 가능성이 있던 키를 전부 재발급하세요.",
    "LK-05": "`dangerouslyAllowBrowser: true`를 제거해 API 호출을 서버 라우트로 옮기고, SSR 직렬화 props에서 secret 필드를 제외하세요.",
    "LK-06": "호스팅 설정(`next.config`, `vercel.json`, `_headers`, Nginx)에 보안 응답 헤더를 추가하고 인증 쿠키에 `HttpOnly; Secure; SameSite`를 지정하세요.",
    "LK-07": "public 스키마 테이블에 `ENABLE ROW LEVEL SECURITY`를 켜고 `auth.uid() = user_id` 기반 정책을 적용하세요(`user_metadata` 참조 금지).",
    "LK-08": "AI/비용 유발 API 라우트 앞단에 세션 인증 + IP/유저 Rate Limit을 추가하고 클라이언트 `useEffect` 무한 루프 조건을 수정하세요.",
    "LK-09": "관리자 여부 판별을 클라이언트 상태·요청 바디가 아닌 서버 세션/JWT 클레임 검증으로 전환하세요.",
    "LK-10": "PG 시크릿·테스트 키를 코드에서 제거하고 재발급한 뒤, 결제 승인은 반드시 서버에서 금액 재검증 후 호출하세요.",
    "LK-11": "모든 데이터 변경 `'use server'` 함수 첫 줄에서 세션(`getUser()`/`auth()`)을 검증하고 미인증 시 즉시 throw/차단하세요.",
    "BN-01": "고정 px 너비를 `max-w-full`/`w-full` 반응형으로 바꾸고, CTA를 가리는 플로팅 요소를 피하며, 터치 타깃 24px 이상·모바일 메뉴 클릭 핸들러를 보장하세요.",
    "BN-02": "첫 화면 절반 이상을 덮는 모달은 크기/지연을 줄이고, 닫기 버튼·`Escape` 키·백드롭 클릭으로 즉시 닫히게 구현하세요.",
    "BN-03": "초기 번들 축소·폰트 `display=swap`·히어로 이미지 `priority`/사전로드를 적용하고 데이터 로딩 중 스켈레톤 UI를 먼저 렌더하세요.",
    "BN-04": "하드코딩된 배경/텍스트 색상을 시맨틱 CSS 변수 또는 `dark:` 클래스로 통일해 OS 다크모드에서도 충분한 대비를 유지하세요.",
    "GR-02": "상용 배포라면 `robots.txt`의 `Disallow: /`와 `<meta name=\"robots\" content=\"noindex\">`를 제거하고 404 페이지가 HTTP 404를 반환하게 하세요.",
    "LG-01": "회원가입/결제 폼에 개인정보처리방침·이용약관 링크를 연결하고 마케팅 수신 동의 체크박스는 선택(미체크 기본)으로 분리하세요.",
    "GH-01": "커밋 이력에 포함된 시크릿/.env 키를 즉시 폐기·재발급하고 `.gitignore`에 등록한 뒤 저장소에서 추적 해제(`git rm --cached`)하세요.",
    "GH-02": "임시 백업/빌드 산출물과 미사용 파일을 실제 동적 참조까지 확인한 뒤 안전 격리·정리하세요.",
    "GH-03": "미사용 패키지를 `package.json`/`requirements.txt`에서 제거하고 민감 정보 `console.log`를 삭제하세요.",
    "GH-04": "프로덕션 코드에 남은 `localhost`/더미 텍스트(`Lorem ipsum`)를 환경변수와 실제 카피로 교체하세요.",
    "GH-05": "`dangerouslySetInnerHTML`/XSS 취약 패턴을 제거·새니타이즈하고 과도하게 큰 단일 파일은 기능 단위로 분리하세요.",
    "GH-06": "알려진 CVE 패키지를 패치 버전으로 올리고 오타 악성 패키지 의심 의존성은 즉시 제거한 뒤 lockfile을 재생성하세요.",
}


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


def _get_openai_model() -> str:
    return (os.getenv("OPENAI_MODEL") or "").strip() or DEFAULT_OPENAI_MODEL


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
        "[0. 절대 실행 규칙 — 바로 코드 수정 금지! 선(先) 보고 · 사용자 선택 후 진행]\n"
        "- 즉시 코드 수정·파일 삭제·명령 실행 금지: 먼저 실제 레포 코드를 읽어 아래 각 항목이 진짜 결함인지(오탐 여부 포함) 검증해.\n"
        "- 반드시 먼저 보고하고 멈춰서 질문해: 아래 형식으로 번호 매긴 표를 출력한 뒤, "
        "\"어떤 번호를 수정할까요? (예: 전체 / 1,2번만 / 제외할 번호)\"라고 사용자에게 질문하고 답변을 기다려.\n"
        "  · 출력 형식: 번호 | 결함 코드 | 실제 코드 확인 결과(진짜 결함 / 오탐) | 수정 대상 파일 | 예상 영향(1줄)\n"
        "- 사용자가 승인한 번호만 최소 diff로 수정해. 승인 전 편집·Scope 외 리팩토링·고아 파일 정리·대형 파일 분할 금지.\n"
        "- 영구 삭제·파괴 명령 금지: rm, rm -rf, unlink, find -delete, git clean, git reset --hard 절대 실행 금지.\n"
        f"- 보호 자산(DO_NOT_TOUCH): {protected_text} 파일은 절대 삭제·이동·임의 분할하지 마.\n"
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
        "1단계 (전수 조사 보고): 아래 후보 각각에 대해 코드 import뿐 아니라 동적 문자열 경로, Dockerfile, .github/workflows, CLI 실행 여부를 `git grep`으로 전수 조사해 "
        "`[번호 | 파일 | 안전 격리 가능 / 보존 필수 | 근거]` 표를 먼저 출력하고, \"어떤 번호를 `_trash_quarantine/`으로 격리할까요?\"라고 사용자에게 질문한 뒤 승인을 기다려.\n"
        "2단계 (소프트 삭제만 허용): 사용자가 승인한 파일만 `rm` 대신 `_trash_quarantine/YYYYMMDD/` 폴더로 `git mv` 이동해.\n"
        "3단계 (빌드 검증): 이동 직후 `npm run build` 및 `pytest`를 실행해 에러가 나면 즉시 `git mv`로 원복해.\n\n"
        "[정리 검토 후보]\n" + "\n".join(items)
    )


def _build_meta_summary_block(
    target_url: str,
    verdict: Verdict,
    modules: ModulesResult,
    detected_stack: Optional[list[str]],
) -> str:
    stack_str = ", ".join(detected_stack) if detected_stack else "미감지"
    core_items = [f for f in (modules.crash + modules.leak + modules.bounce + modules.repo) if f.axis == "release"]
    total_core = len(core_items)
    passed_core = sum(1 for f in core_items if f.passed)
    passed_titles = [f.title for f in core_items if f.passed and f.status != "na"][:12]

    lines = [
        f"대상 URL: `{target_url}`",
        f"감지된 스택: {stack_str}",
        f"서비스 유형: {verdict.site_profile or '일반 웹'}",
        f"진단 등급·점수: {verdict.grade} · {verdict.total_score}/100점 ({verdict.benchmark_tier or '표준'})",
    ]
    if verdict.pillar_scores:
        pillar_text = " · ".join(f"{p.label} {p.score}/{p.max_score}" for p in verdict.pillar_scores)
        lines.append(f"영역별 점수: {pillar_text}")
    verify_line = f"검증 현황: 핵심 검증 {passed_core}/{total_core}건 통과"
    if verdict.auth_wall_detected:
        verify_line += " · 인증 벽 감지(로그인 이후 화면은 정적/제한 검수)"
    lines.append(verify_line)

    waste = verdict.estimated_waste_per_1k_visitors
    if waste.extra_api_calls > 0 or waste.wasted_bandwidth_gb > 0:
        lines.append(
            f"1,000명당 추정 낭비: 추가 API +{waste.extra_api_calls:,}회 · 낭비 트래픽 {waste.wasted_bandwidth_gb}GB"
        )
    if passed_titles:
        lines.append(f"이미 통과한 핵심 항목 (회귀 금지): {', '.join(passed_titles)}")
    return "\n".join(lines)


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
    meta_block = _build_meta_summary_block(target_url, verdict, modules, detected_stack)

    if not critical_and_warn:
        if verdict.hygiene_issue_count > 0:
            briefing = [
                "치명 크래시·시크릿 유출 0건",
                f"레포 내부 정리 후보 {verdict.hygiene_issue_count}건 — 배포는 OK",
                "아래 2단계 정리 조사 프롬프트 참고 후 필요 시 격리",
            ]
        else:
            briefing = [
                "치명 크래시·요금 누수 차단 확인",
                "배포 버튼 직후 과금 폭탄 위험 0건",
                f"AI 티 지수 {verdict.slop_score}% · 디자인만 거슬리지 않으면 바로 오픈 각",
            ]
        slop_lines = "\n".join(
            f"{idx}. [{f.code}] {f.title}: {f.detail}" for idx, f in enumerate(slop_failed, 1)
        ) or "- 추가 필수 수정 항목 없음"
        prompt = (
            "[Anti-Hero 검수 리포트 — 실서비스 필수 결함 없음]\n"
            f"{meta_block}\n"
            f"AI 티 지수: {verdict.slop_score}%\n\n"
            "바로 코드를 수정하지 말고, 아래 디자인/타이포 개선 후보를 실제 코드에서 확인한 뒤 표로 보고하고 "
            "\"어떤 번호를 다듬을까요?\"라고 사용자에게 먼저 물어본 뒤 진행해:\n"
            + slop_lines
        )
        return HeroTurn(briefing_lines=briefing, agent_fix_prompt=prompt, cleanup_fix_prompt=cleanup_prompt)

    core_items = [f for f in (modules.crash + modules.leak + modules.bounce + modules.repo) if f.axis == "release"]
    total_core = len(core_items)
    passed_core = sum(1 for f in core_items if f.passed)

    top = critical_and_warn[0]
    extra_cnt = len(critical_and_warn) - 1
    extra_suffix = f" 외 {extra_cnt}건" if extra_cnt > 0 else ""
    line1 = f"{top.title} — {top.metric or top.title}{extra_suffix}"

    waste = verdict.estimated_waste_per_1k_visitors
    if top.code in ("LK-03", "LK-04", "LK-05"):
        line2 = "봇 10분 스캔에 키 털림 확정 — 내일 아침 요금 폭탄 직행"
    elif top.code == "LK-06":
        line2 = "외부 투명 프레임 클릭재킹 무방비 — 브라우저 보안 껍데기 상태"
    elif top.code == "CR-03" and top.severity == "warning":
        line2 = "링크 공유마다 썸네일 파손 — 클릭률 절반 증발 각"
    elif top.code in ("CR-01", "CR-02", "CR-03", "CR-04", "CR-05", "CR-06"):
        line2 = "첫 유저 10명 안에 버튼 먹통·중복 요청 제보 100% 직행"
    elif top.code == "GH-01":
        line2 = "퍼블릭 레포 .env·시크릿 노출 — 크롤링 봇 먹잇감 1순위"
    elif top.code == "LK-11":
        line2 = "Server Action 세션 검증 누락 — 외부 호출 한 방에 DB 변조"
    elif top.code == "GH-06":
        line2 = "패키지 치명 CVE·오타 악성 위험 — 즉시 버전 업·교체 필수"
    elif top.code.startswith("GH-"):
        line2 = "소스 내부 고아 파일·위험 패턴 누적 — 배포 전 구조 정리 필요"
    elif waste.extra_api_calls > 0 or waste.wasted_bandwidth_gb > 0:
        line2 = f"방문자 1,000명당 API +{waste.extra_api_calls:,}회 · 트래픽 {waste.wasted_bandwidth_gb}GB 누수 확정"
    else:
        line2 = "모바일·저속망 진입 시 3초 컷 — 유저 반 이상 바로 이탈"

    line3 = (
        f"핵심 검사 {passed_core}/{total_core} 통과 · AI 티 지수 {verdict.slop_score}% · 아래 지시서 복사 후 수리"
    )
    lines = [line1, line2, line3]

    must_fix = critical_and_warn
    must_cards: list[str] = []
    for idx, f in enumerate(must_fix, start=1):
        prefix = f.code.split("-")[0]
        cat_label = _CATEGORY_LABELS.get(prefix, "기타")
        card_lines = [f"### {idx}. [{f.code} · {f.severity.upper()} · {cat_label}] {f.title}"]
        if f.metric:
            card_lines.append(f"- 측정치: {f.metric}")
        if f.evidence_selector:
            card_lines.append(f"- 발견 위치/타깃: `{f.evidence_selector}`")
        card_lines.append(f"- 관측된 팩트: {f.detail}")
        guide = _FIX_GUIDES.get(f.code)
        if guide:
            card_lines.append(f"- 점검·수정 방향: {guide}")
        must_cards.append("\n".join(card_lines))

    dynamic_checks = "\n".join(
        f"- {_CHECK_HINTS[f.code]}" for f in must_fix if f.code in _CHECK_HINTS
    )

    stack_hints: list[str] = []
    if detected_stack:
        if "Next.js" in detected_stack and any(f.code in ("LK-05", "LK-06", "LK-11") for f in must_fix):
            stack_hints.append("- Next.js: `next.config.ts`의 `headers()`, `'use server'` 세션 검증, Server Component props 필터링 점검")
        if "Vercel" in detected_stack and any(f.code == "LK-06" for f in must_fix):
            stack_hints.append("- Vercel: `vercel.json` headers 규칙으로 전역 보안 헤더 적용 가능")
        if "Cloudflare" in detected_stack and any(f.code == "LK-06" for f in must_fix):
            stack_hints.append("- Cloudflare Pages: `public/_headers` 파일로 전역 보안 헤더 적용 가능")
        if "Supabase" in detected_stack and any(f.code in ("LK-03", "LK-05", "LK-07") for f in must_fix):
            stack_hints.append("- Supabase: `sb_secret_`/`service_role` 키 서버 전용 분리 및 모든 `public` 테이블 RLS 활성화")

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

    stack_hint_block = ("\n\n[스택별 점검 포인트]\n" + "\n".join(stack_hints)) if stack_hints else ""
    guardrail = _build_stage1_guardrail(protected_assets)
    prompt = (
        f"[Anti-Hero 1단계: 실서비스 위험(축 A) 긴급 수정 전용]\n"
        f"{meta_block}"
        f"{rotation_note}{safety_note}\n\n"
        f"{guardrail}\n"
        "1. 아래 결함 후보를 실제 코드에서 확인해 보고하고, 사용자가 선택한 번호만 최소 변경으로 수정해:\n\n"
        + "\n\n".join(must_cards)
        + stack_hint_block
        + dropin_block
        + "\n\n2. 승인된 항목 수정 후 회귀 검증 (빌드/테스트 통과 + git status로 보호 자산 무결성 확인):\n"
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
        elif "cloudflare" in stack_low:
            blocks.append(
                "[참고 스니펫 — Cloudflare Pages public/_headers]\n"
                "/*\n"
                "  X-Content-Type-Options: nosniff\n"
                "  X-Frame-Options: DENY\n"
                "  Referrer-Policy: strict-origin-when-cross-origin"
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

    if "CR-01" in codes:
        blocks.append(
            "[참고 스니펫 — 중복 클릭/요청 잠금]\n"
            "if (isSubmitting) return;\n"
            "setIsSubmitting(true);\n"
            "try { await submitAction(); } finally { setIsSubmitting(false); }\n"
            "// <button type=\"submit\" disabled={isSubmitting}>"
        )

    if "CR-06" in codes:
        blocks.append(
            "[참고 스니펫 — 연타/빈 상태 크래시 방지]\n"
            "// 1) 선택 체이닝 & 기본값: (items ?? []).map(...)\n"
            "// 2) UI 전체 백지화 방지용 React ErrorBoundary 감싸기"
        )

    if "BN-02" in codes:
        blocks.append(
            "[참고 스니펫 — 첫 화면 모달 Escape·백드롭 닫기]\n"
            "useEffect(() => {\n"
            "  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };\n"
            "  window.addEventListener('keydown', onKey);\n"
            "  return () => window.removeEventListener('keydown', onKey);\n"
            "}, [onClose]);"
        )

    if "LG-01" in codes:
        blocks.append(
            "[참고 스니펫 — 개인정보 링크 + 선택 마케팅 동의]\n"
            '<label><input type="checkbox" name="marketing_opt_in" /> [선택] 혜택 알림 수신 동의</label>\n'
            '<a href="/privacy" target="_blank" rel="noopener">개인정보처리방침</a>'
        )

    return ("\n\n" + "\n\n".join(blocks)) if blocks else ""


def _is_rate_limit_error(exc: Exception) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if code == 429:
        return True
    msg = str(exc).lower()
    return any(tok in msg for tok in ("429", "resource_exhausted", "quota", "rate limit", "too many requests"))


def _build_thinking_config(model: str) -> Any:
    from google.genai import types

    low = model.lower()
    if "2.5" in low:
        return types.ThinkingConfig(thinking_budget=0)
    if any(tag in low for tag in ("3.", "4.")):
        return types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL)
    return None


def _sanitize_copy_text(text: str, preserve_newlines: bool = False) -> str:
    def _clean_line(raw: str) -> str:
        s = raw.strip().strip('"\'').strip()
        s = _INTERNAL_CODE_RE.sub("", s)
        # Clean leftover bracket/comma artifacts such as "[, , , 중 택1]" -> "[중 택1]" or strip empty "[ , ]"
        s = re.sub(r"\[\s*(?:[,·/|]+\s*)+", "[", s)
        s = re.sub(r"(?:\s*[,·/|]+)+\s*\]", "]", s)
        s = re.sub(r"\[\s*\]", "", s)
        s = re.sub(r"^\s*[,·/|]+\s*", "", s)
        s = re.sub(r"\s{2,}", " ", s).strip()
        return s

    if preserve_newlines:
        normalized = text.replace("\r\n", "\n").replace("\r", "\n")
        cleaned_lines: list[str] = []
        for raw_line in normalized.split("\n"):
            line = _clean_line(raw_line)
            if line:
                cleaned_lines.append(line)
        return "\n".join(cleaned_lines[:4])
    return _clean_line(text)


def _get_genai_client(api_key: str) -> Any:
    global _GENAI_CLIENT_CACHE
    if _GENAI_CLIENT_CACHE is not None and _GENAI_CLIENT_CACHE[0] == api_key:
        return _GENAI_CLIENT_CACHE[1]
    from google import genai

    client = genai.Client(api_key=api_key)
    _GENAI_CLIENT_CACHE = (api_key, client)
    return client


def _build_copy_prompt(fact_json: str) -> str:
    return (
        "너는 '코리안 안티히어로 꼬마 저승사자'야. 문장형 설명어·마침표(.)·이모지 없이 "
        "짧고 찰진 명사형/단문 팩트폭행 펀치라인으로 말해. 자연스러운 리듬·라임이 맞으면 더 좋아(억지 라임은 금지).\n"
        "아래 압축 검수 팩트만 보고 JSON으로만 응답해:\n"
        '{"headline": "줄바꿈(\\n) 포함 2~4줄 펀치라인", "briefing_lines": ["줄1", "줄2", "줄3"]}\n'
        "규칙:\n"
        "1. headline은 줄당 8~20자 내외로 짧고 세게 찌르며, 수정할 결함 수에 맞춰 줄 수를 동적으로 조절:\n"
        '   - 결함 0~1건(2줄): 예) "모바일 터치 영역 작아\\n사용자 조작 불편 직빵", "보안 헤더 2종 누락\\n클릭재킹 방어 구멍 뻥"\n'
        '   - 결함 2건(2~3줄): 예) "보안 헤더 2종 누락\\n모바일 화면 가로 폭발\\n이대로 열면 이탈 직행"\n'
        '   - 결함 3건 이상(3~4줄): 예) "시크릿 키 번들 직행\\n결제 버튼 중복 발사\\n모바일 390px 가로 폭발\\n배포 금지 로컬 봉인 각"\n'
        "2. briefing_lines도 늘어지는 서술형 대신 팩트폭행 단문 3줄: "
        "[1줄: 핵심 결함, 2줄: 실유저·보안·비용 타격, 3줄: 통과 현황과 '아래 수정 지시서 복사' 안내(대괄호 나열 금지)].\n"
        "3. LK-06, CR-01, BN-02, GH-01 같은 내부 영문-숫자 코드와 [..., ...] 대괄호 목록은 절대 쓰지 마.\n"
        "4. 입력 JSON에 없는 결함·수치·기술 스택을 지어내지 마.\n\n"
        f"FACTS:\n{fact_json}"
    )


def _parse_copy_json(raw_text: str) -> Optional[dict]:
    data = json.loads(raw_text)
    if not isinstance(data, dict):
        return None

    raw_lines = data.get("briefing_lines")
    if not isinstance(raw_lines, list) or len(raw_lines) != 3:
        return None
    lines: list[str] = []
    for item in raw_lines:
        if not isinstance(item, str):
            return None
        cleaned = _sanitize_copy_text(item)
        if not cleaned or re.search(r"\[\s*,|,\s*,", cleaned):
            return None
        lines.append(cleaned[:180])

    raw_headline = data.get("headline")
    headline: Optional[str] = None
    if isinstance(raw_headline, str):
        cand = _sanitize_copy_text(raw_headline, preserve_newlines=True)
        if 10 <= len(cand) <= 130:
            headline = cand

    return {"headline": headline, "briefing_lines": lines}


def _call_openai_sync(fact_json: str) -> Optional[dict]:
    api_key = (os.getenv("OPENAI_API_KEY") or "").strip()
    if not api_key:
        return None
    import httpx

    resp = httpx.post(
        "https://api.openai.com/v1/chat/completions",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json={
            "model": _get_openai_model(),
            "messages": [{"role": "user", "content": _build_copy_prompt(fact_json)}],
            "response_format": {"type": "json_object"},
            "max_tokens": 280,
            "temperature": 0.25,
        },
        timeout=7.0,
    )
    if resp.status_code == 429:
        raise RuntimeError(f"OpenAI 429 rate limit: {resp.text[:120]}")
    resp.raise_for_status()
    payload = resp.json()
    content = payload["choices"][0]["message"]["content"]
    if not isinstance(content, str) or not content.strip():
        return None
    return _parse_copy_json(content)


def _call_gemini_sync(fact_json: str) -> Optional[dict]:
    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return None
    from google.genai import types

    model = _get_gemini_model()
    client = _get_genai_client(api_key)
    prompt = _build_copy_prompt(fact_json)

    cfg_kwargs: dict[str, Any] = {
        "response_mime_type": "application/json",
        "max_output_tokens": 280,
        "temperature": 0.25,
    }
    thinking_cfg = _build_thinking_config(model)
    if thinking_cfg is not None:
        cfg_kwargs["thinking_config"] = thinking_cfg

    resp = client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(**cfg_kwargs),
    )
    return _parse_copy_json(resp.text)


def _build_compact_llm_facts(
    verdict: Verdict,
    modules: ModulesResult,
    detected_stack: Optional[list[str]],
) -> str:
    runtime_failed = _collect_failed(modules, include_repo=False, axes=("release",))
    repo_release_issues = sum(
        1 for f in modules.repo if not f.passed and f.axis == "release" and f.severity in ("critical", "warning")
    )
    core_items = [f for f in (modules.crash + modules.leak + modules.bounce + modules.repo) if f.axis == "release"]
    passed_core = sum(1 for f in core_items if f.passed)

    waste = verdict.estimated_waste_per_1k_visitors
    facts = {
        "grade": verdict.grade,
        "score": verdict.total_score,
        "tier": verdict.benchmark_tier,
        "profile": verdict.site_profile or "일반 웹",
        "stack": list(detected_stack or [])[:5],
        "passed": f"{passed_core}/{len(core_items)}",
        "slop": verdict.slop_score,
        "hygiene_count": verdict.hygiene_issue_count,
        "waste_api": waste.extra_api_calls,
        "waste_gb": waste.wasted_bandwidth_gb,
        "repo_release_issues": repo_release_issues,
        "issues": [
            {
                "sev": f.severity,
                "title": f.title,
                "metric": f.metric or "",
                "summary": f.detail[:90],
            }
            for f in runtime_failed[:5]
        ],
    }
    return json.dumps(facts, ensure_ascii=False, separators=(",", ":"))


def _build_stable_copy_cache_key(
    verdict: Verdict,
    modules: ModulesResult,
    detected_stack: Optional[list[str]],
    openai_key: str,
    gemini_key: str,
) -> str:
    failed_sig = sorted(
        f"{f.code}:{f.severity}:{f.axis}"
        for f in (modules.crash + modules.leak + modules.bounce + modules.repo)
        if not f.passed
    )
    stable_payload = {
        "oai": _get_openai_model() if openai_key else "",
        "gem": _get_gemini_model() if gemini_key else "",
        "grade": verdict.grade,
        "score": verdict.total_score,
        "tier": verdict.benchmark_tier,
        "profile": verdict.site_profile or "",
        "slop": verdict.slop_score,
        "failed": failed_sig,
        "stack": sorted(list(detected_stack or [])[:5]),
    }
    return hashlib.sha256(
        json.dumps(stable_payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


async def generate_hero_turn(
    target_url: str,
    verdict: Verdict,
    modules: ModulesResult,
    detected_stack: Optional[list[str]] = None,
    protected_assets: Optional[list[str]] = None,
) -> HeroTurn:
    global _GEMINI_COOLDOWN_UNTIL, _OPENAI_COOLDOWN_UNTIL

    base_turn = build_fallback_hero_turn(
        target_url,
        verdict,
        modules,
        detected_stack=detected_stack,
        protected_assets=protected_assets,
    )

    openai_key = (os.getenv("OPENAI_API_KEY") or "").strip()
    gemini_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not openai_key and not gemini_key:
        return base_turn

    fact_json = _build_compact_llm_facts(verdict, modules, detected_stack)
    cache_key = _build_stable_copy_cache_key(verdict, modules, detected_stack, openai_key, gemini_key)
    cached = _COPY_CACHE.get(cache_key)
    if cached is not None:
        _COPY_CACHE.move_to_end(cache_key)
        cached_headline, cached_lines = cached
        return base_turn.model_copy(
            update={"headline": cached_headline, "briefing_lines": list(cached_lines)}
        )

    now = time.monotonic()
    providers: list[tuple[str, Any]] = []
    if openai_key and now >= _OPENAI_COOLDOWN_UNTIL:
        providers.append(("openai", _call_openai_sync))
    if gemini_key and now >= _GEMINI_COOLDOWN_UNTIL:
        providers.append(("gemini", _call_gemini_sync))

    for provider_name, fn in providers:
        try:
            res = await asyncio.wait_for(asyncio.to_thread(fn, fact_json), timeout=7.5)
            if isinstance(res, dict) and isinstance(res.get("briefing_lines"), list) and len(res["briefing_lines"]) == 3:
                headline = res.get("headline")
                lines = list(res["briefing_lines"])
                _COPY_CACHE[cache_key] = (headline, lines)
                if len(_COPY_CACHE) > _COPY_CACHE_MAX:
                    _COPY_CACHE.popitem(last=False)
                return base_turn.model_copy(update={"headline": headline, "briefing_lines": lines})
        except Exception as exc:
            if _is_rate_limit_error(exc):
                if provider_name == "openai":
                    _OPENAI_COOLDOWN_UNTIL = time.monotonic() + _COOLDOWN_SECONDS
                else:
                    _GEMINI_COOLDOWN_UNTIL = time.monotonic() + _COOLDOWN_SECONDS
                logger.warning("%s API rate-limited (429); cooling down %.0fs and falling back", provider_name, _COOLDOWN_SECONDS)
            else:
                logger.warning("%s copy fallback triggered: %s", provider_name, str(exc)[:120])

    return base_turn
