import ipaddress
import os
import socket
from dataclasses import dataclass
from typing import Optional
from urllib.parse import urlparse

LOCAL_MSG = "네 컴퓨터 안방 주소잖아. 거길 뚫으려면 웹 말고 내 로컬 MCP를 꽂아."
SELF_SCAN_MSG = "감히 내 주소를 넣어??"
GOV_FIN_MSG = "나 안티히어로지 범죄자는 아니야. 잡혀갈 데는 안 건드려."
BIGTECH_MSG = "내가 쫄아서 안간것같아?? 나대지말고 너 사이트 넣어"
BAD_URL_MSG = "URL 형식이 깨져 있어. https:// 로 시작하는 정상 주소를 넣어."
DNS_FAIL_MSG = "없는 도메인이거나 아직 DNS가 안 열렸어. 주소 오타부터 확인해."

GOV_SUFFIXES = (".go.kr", ".gov", ".mil", ".gov.uk", ".go.jp")

FINANCE_DOMAINS = {
    "kbstar.com",
    "shinhan.com",
    "wooribank.com",
    "hanabank.com",
    "nhbank.com",
    "ibk.co.kr",
    "kakaobank.com",
    "tossbank.com",
    "kbanknow.com",
    "kiwoom.com",
    "miraeasset.com",
    "samsungpop.com",
    "truefriend.com",
    "kbsec.com",
    "chase.com",
    "bankofamerica.com",
    "wellsfargo.com",
    "citibank.com",
}

BIGTECH_DOMAINS = {
    "naver.com",
    "google.com",
    "youtube.com",
    "kakao.com",
    "daum.net",
    "coupang.com",
    "instagram.com",
    "facebook.com",
    "apple.com",
    "amazon.com",
    "github.com",
    "x.com",
    "twitter.com",
    "netflix.com",
    "microsoft.com",
    "linkedin.com",
    "tiktok.com",
}

PAYMENT_TOKENS = ("toss", "stripe", "portone", "iamport", "paypal")
SELF_DOMAINS = {"anti-hero.kr", "antihero.kr"}


def _get_self_domains() -> set[str]:
    extra = (os.getenv("ANTIHERO_SELF_DOMAINS") or "").strip()
    if not extra:
        return SELF_DOMAINS
    parsed = {
        part.strip().lower().strip(".").removeprefix("www.")
        for part in extra.split(",")
        if part.strip()
    }
    return SELF_DOMAINS | parsed


@dataclass
class GuardDecision:
    allowed: bool
    normalized_url: str
    reason: Optional[str] = None
    easter_egg_message: Optional[str] = None


def _matches_domain(host: str, domain_set: set[str]) -> bool:
    return any(host == d or host.endswith("." + d) for d in domain_set)


def is_payment_domain(hostname: str) -> bool:
    host = (hostname or "").lower().strip(".")
    return any(tok in host for tok in PAYMENT_TOKENS)


def is_blocked_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return True
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def normalize_url(raw: str) -> str:
    s = (raw or "").strip()
    if not s:
        raise ValueError("empty")
    if "://" not in s:
        s = "https://" + s
    parsed = urlparse(s)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.hostname:
        raise ValueError("invalid scheme or host")
    return s


def resolve_and_check_host(hostname: str) -> tuple[bool, Optional[str]]:
    """Verify hostname does not resolve to private/loopback/link-local IPs."""
    host = (hostname or "").lower().strip(".").strip("[]")
    if not host:
        return False, BAD_URL_MSG

    if host in ("localhost", "0.0.0.0", "::1") or host.endswith((".localhost", ".local")):
        return False, LOCAL_MSG

    # Literal IP: decide without DNS. Hostnames fall through to DNS resolution.
    try:
        ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        return (False, LOCAL_MSG) if is_blocked_ip(host) else (True, None)

    try:
        infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except OSError:
        return False, DNS_FAIL_MSG

    if not infos:
        return False, DNS_FAIL_MSG

    for info in infos:
        ip_str = info[4][0].split("%")[0]
        if is_blocked_ip(ip_str):
            return False, LOCAL_MSG

    return True, None


def check_url_sync(raw_url: str) -> GuardDecision:
    try:
        normalized = normalize_url(raw_url)
    except ValueError:
        return GuardDecision(
            allowed=False,
            normalized_url=raw_url,
            reason="invalid_url",
            easter_egg_message=BAD_URL_MSG,
        )

    parsed = urlparse(normalized)
    host = (parsed.hostname or "").lower().strip(".")

    if host in ("localhost", "0.0.0.0", "::1") or host.endswith((".localhost", ".local")):
        return GuardDecision(
            allowed=False,
            normalized_url=normalized,
            reason="ssrf_local",
            easter_egg_message=LOCAL_MSG,
        )

    # Check literal IP immediately
    try:
        ipaddress.ip_address(host.strip("[]"))
        if is_blocked_ip(host.strip("[]")):
            return GuardDecision(
                allowed=False,
                normalized_url=normalized,
                reason="ssrf_private_ip",
                easter_egg_message=LOCAL_MSG,
            )
    except ValueError:
        pass

    if _matches_domain(host, _get_self_domains()):
        return GuardDecision(
            allowed=False,
            normalized_url=normalized,
            reason="self_scan",
            easter_egg_message=SELF_SCAN_MSG,
        )

    if any(host.endswith(sfx) for sfx in GOV_SUFFIXES) or _matches_domain(host, FINANCE_DOMAINS):
        return GuardDecision(
            allowed=False,
            normalized_url=normalized,
            reason="gov_or_finance",
            easter_egg_message=GOV_FIN_MSG,
        )

    if _matches_domain(host, BIGTECH_DOMAINS):
        return GuardDecision(
            allowed=False,
            normalized_url=normalized,
            reason="bigtech",
            easter_egg_message=BIGTECH_MSG,
        )

    ok, err_msg = resolve_and_check_host(host)
    if not ok:
        return GuardDecision(
            allowed=False,
            normalized_url=normalized,
            reason="ssrf_or_dns",
            easter_egg_message=err_msg,
        )

    return GuardDecision(allowed=True, normalized_url=normalized)
