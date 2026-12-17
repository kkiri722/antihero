import asyncio
import io
import json
import os
import posixpath
import re
import tarfile
from dataclasses import dataclass, field
from typing import Optional
from urllib.parse import quote, urlparse

import httpx

from backend.engine import cve_catalog
from backend.models import CheckFinding

REPO_MISMATCH_MSG = (
    "야, 장난치지 마. 깃허브 주소 제대로 안 올린 것 같은데?? "
    "이 사이트랑 레포가 아예 딴판이잖아. 맞는 레포 주소로 다시 넣어."
)
INVALID_GITHUB_URL_MSG = (
    "야, 장난치지 마. 깃허브 주소 형식이 이상한데? "
    "https://github.com/아이디/레포명 형태로 제대로 넣어."
)

MAX_TARBALL_BYTES = 20 * 1024 * 1024
MAX_LISTED_PATHS = 3000
MAX_TEXT_FILES = 350
MAX_FETCH_TEXT_FILES = 180
MAX_SINGLE_TEXT_BYTES = 200 * 1024
MAX_TOTAL_TEXT_BYTES = 6 * 1024 * 1024

_ETAG_CACHE_LIMIT = 64
_META_ETAG_CACHE: dict[tuple[str, str], dict] = {}
_TREE_ETAG_CACHE: dict[tuple[str, str, str], dict] = {}

_OWNER_REPO_RE = re.compile(r"^[A-Za-z0-9._-]+$")
_SKIP_DIR_PARTS = {"node_modules", ".git", "dist", "build", ".next", ".nuxt", ".venv", "venv", "__pycache__"}
_LOCKFILES = {"package-lock.json", "pnpm-lock.yaml", "yarn.lock"}
_TEXT_EXTS = {
    ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".vue", ".svelte",
    ".html", ".css", ".scss", ".py", ".json", ".toml", ".yaml", ".yml",
    ".md", ".sql",
}
_GENERIC_REPO_NAMES = {
    "website", "frontend", "backend", "client", "server", "app", "web",
    "demo", "test", "portfolio", "landing", "project", "homepage",
}
_GENERIC_TITLES = {
    "home", "index", "app", "react app", "vite app", "create next app",
    "vite + react", "vite + react + ts", "welcome", "document", "untitled",
}
_STOPWORDS = {
    "http", "https", "www", "com", "net", "org", "app", "dev", "html", "index",
    "home", "login", "signup", "sign", "main", "page", "view", "click", "submit",
    "button", "menu", "more", "next", "prev", "close", "open", "start", "free",
    "test", "demo", "about", "contact", "terms", "privacy", "loading", "error",
    "로그인", "회원가입", "시작하기", "더보기", "닫기", "확인", "취소", "제출", "저장", "검색", "홈으로",
}
_TOKEN_RE = re.compile(r"[가-힣]{2,}|[a-zA-Z0-9][a-zA-Z0-9_-]{2,}")

# GH-01 patterns
_SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("Stripe Live Key", re.compile(r"\b(?:sk_live|rk_live)_[A-Za-z0-9]{16,}\b")),
    ("OpenAI Key", re.compile(r"\bsk-(?:proj|live|svcacct)-[A-Za-z0-9_-]{20,}\b")),
    ("Anthropic Key", re.compile(r"\bsk-ant-[A-Za-z0-9_-]{20,}\b")),
    ("Supabase Secret", re.compile(r"\bsb_secret_[A-Za-z0-9_-]{16,}\b")),
    ("GitHub Token", re.compile(r"\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b")),
    ("AWS Access Key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("Google AIza Key", re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")),
    ("Private Key Block", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
]
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
_PLACEHOLDER_HINTS = ("example", "placeholder", "your_", "dummy", "changeme", "xxx", "sample", "test_key")

# GH-02/03/04/05 patterns
_IGNORED_PACKAGES = {
    "react", "react-dom", "next", "vite", "vue", "svelte", "nuxt", "astro",
    "typescript", "tailwindcss", "@tailwindcss/vite", "@tailwindcss/postcss",
    "autoprefixer", "postcss", "eslint", "prettier", "tsx", "ts-node",
}
_ENTRY_BASENAMES = {
    "main", "index", "app", "layout", "page", "route", "error", "loading",
    "not-found", "global-error", "template", "middleware", "instrumentation",
    "vite-env.d", "env.d", "setup",
}
_PROTECTED_ARTIFACT_EXTS = {
    ".cbm", ".onnx", ".pt", ".pth", ".safetensors", ".pkl", ".joblib",
    ".h5", ".gguf", ".parquet", ".sqlite", ".db", ".wasm",
}
_STANDALONE_SCRIPT_RE = re.compile(r"if\s+__name__\s*==\s*['\"]__main__['\"]|\b(?:argparse|typer|click)\b")
_LOCALHOST_RE = re.compile(r"https?://(?:localhost|127\.0\.0\.1)(?::\d+)?", re.IGNORECASE)
_LOCALHOST_ALLOW_HINTS = ("env", "allow_origins", "cors", "||", "??", "default", "fallback", "demo", "proxy", "dev")
_TODO_RE = re.compile(r"\b(?:TODO|FIXME)\b")
_CONSOLE_LOG_RE = re.compile(r"\bconsole\.log\s*\(")
_IMPORT_SPEC_RE = re.compile(
    r"""(?:from\s+['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"])"""
)
_CSS_IMPORT_RE = re.compile(r"""@import\s+(?:url\()?['"]([^'"]+)['"]""")


@dataclass
class RepoSnapshot:
    owner: str
    repo: str
    homepage: str = ""
    default_branch: str = "main"
    all_paths: list[tuple[str, int]] = field(default_factory=list)
    text_files: dict[str, str] = field(default_factory=dict)


def parse_github_repo_url(raw: str) -> Optional[tuple[str, str]]:
    text = (raw or "").strip()
    if not text:
        return None
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", text):
        text = "https://" + text
    p = urlparse(text)
    if p.scheme.lower() not in ("http", "https"):
        return None
    if (p.hostname or "").lower() not in ("github.com", "www.github.com"):
        return None
    parts = [seg for seg in p.path.split("/") if seg]
    if len(parts) < 2:
        return None
    owner = parts[0]
    repo = parts[1][:-4] if parts[1].endswith(".git") else parts[1]
    if not owner or not repo or owner in (".", "..") or repo in (".", ".."):
        return None
    if not _OWNER_REPO_RE.match(owner) or not _OWNER_REPO_RE.match(repo):
        return None
    return owner, repo


def _is_text_candidate(rel_path: str) -> bool:
    parts = rel_path.split("/")
    if any(part in _SKIP_DIR_PARTS for part in parts[:-1]):
        return False
    name = parts[-1]
    low = name.lower()
    if low in _LOCKFILES:
        return False
    if low == "cname" or low.startswith(".env"):
        return True
    _, ext = posixpath.splitext(low)
    return ext in _TEXT_EXTS


def _is_test_or_doc_path(rel_path: str) -> bool:
    low = rel_path.lower()
    if low.endswith((".md", ".txt", ".rst")):
        return True
    parts = low.split("/")
    if any(p in ("test", "tests", "__tests__", "spec", "specs", "docs", "doc", ".agents") for p in parts):
        return True
    name = parts[-1]
    return ".test." in name or ".spec." in name or name.startswith("test_")


def _is_client_source(rel_path: str) -> bool:
    low = rel_path.lower()
    if _is_test_or_doc_path(low):
        return False
    _, ext = posixpath.splitext(low)
    if ext not in (".ts", ".tsx", ".js", ".jsx", ".vue", ".svelte"):
        return False
    if "/api/" in low or low.startswith(("backend/", "server/", "api/", "supabase/functions/")):
        return False
    return True


def _mask_secret(raw: str) -> str:
    if len(raw) <= 10:
        return raw[:3] + "***"
    return f"{raw[:6]}...{raw[-4:]}"


_MANIFEST_NAMES = {
    "package.json", "requirements.txt", "pyproject.toml",
    "readme.md", "cname", "vercel.json", "netlify.toml",
    "dockerfile", "docker-compose.yml", "docker-compose.yaml",
    "procfile", "railway.toml", "makefile", ".gitattributes",
}


def _is_priority_manifest(rel_path: str) -> bool:
    low = rel_path.lower()
    base = posixpath.basename(low)
    return (
        base in _MANIFEST_NAMES
        or base.startswith(".env")
        or low.startswith(".github/workflows/")
    )


def _can_read_text(rel_path: str, size: int, is_manifest: bool) -> bool:
    if size <= 0 or size > MAX_SINGLE_TEXT_BYTES:
        return False
    if not is_manifest and rel_path.lower().endswith(".json") and size > 80 * 1024:
        return False
    return _is_text_candidate(rel_path)


def _put_bounded_cache(cache: dict, key, val: dict) -> None:
    if len(cache) >= _ETAG_CACHE_LIMIT and key not in cache:
        oldest = next(iter(cache))
        cache.pop(oldest, None)
    cache[key] = val


async def _fetch_via_tarball(
    client: httpx.AsyncClient,
    owner: str,
    repo: str,
    default_branch: str,
    homepage: str,
) -> RepoSnapshot:
    buf = io.BytesIO()
    async with client.stream(
        "GET",
        f"https://api.github.com/repos/{owner}/{repo}/tarball/{default_branch}",
        timeout=10.0,
    ) as tar_resp:
        if tar_resp.status_code >= 400:
            raise ValueError(f"GitHub 소스 아카이브를 내려받지 못했어 (HTTP {tar_resp.status_code}).")
        total = 0
        async for chunk in tar_resp.aiter_bytes(65536):
            total += len(chunk)
            if total > MAX_TARBALL_BYTES:
                raise ValueError("GitHub 레포 압축 용량이 20MB를 초과해 정적 검사를 중단했어.")
            buf.write(chunk)

    buf.seek(0)
    all_paths: list[tuple[str, int]] = []
    text_files: dict[str, str] = {}
    total_text_bytes = 0

    with tarfile.open(fileobj=buf, mode="r:gz") as tf:
        members = [m for m in tf if m.isfile()]
        for member in members:
            parts = member.name.split("/", 1)
            rel_path = parts[1] if len(parts) > 1 else parts[0]
            if not rel_path:
                continue
            if len(all_paths) < MAX_LISTED_PATHS:
                all_paths.append((rel_path, member.size))
            if (
                _is_priority_manifest(rel_path)
                and _can_read_text(rel_path, member.size, True)
                and len(text_files) < MAX_TEXT_FILES
                and total_text_bytes + member.size <= MAX_TOTAL_TEXT_BYTES
            ):
                extracted = tf.extractfile(member)
                if extracted is not None:
                    raw_bytes = extracted.read()
                    if b"\x00" not in raw_bytes[:1024]:
                        text_files[rel_path] = raw_bytes.decode("utf-8", errors="replace")
                        total_text_bytes += len(raw_bytes)

        for member in members:
            parts = member.name.split("/", 1)
            rel_path = parts[1] if len(parts) > 1 else parts[0]
            if not rel_path or rel_path in text_files:
                continue
            if (
                len(text_files) < MAX_TEXT_FILES
                and total_text_bytes + member.size <= MAX_TOTAL_TEXT_BYTES
                and _can_read_text(rel_path, member.size, False)
            ):
                extracted = tf.extractfile(member)
                if extracted is not None:
                    raw_bytes = extracted.read()
                    if b"\x00" not in raw_bytes[:1024]:
                        text_files[rel_path] = raw_bytes.decode("utf-8", errors="replace")
                        total_text_bytes += len(raw_bytes)

    return RepoSnapshot(
        owner=owner,
        repo=repo,
        homepage=homepage,
        default_branch=default_branch,
        all_paths=all_paths,
        text_files=text_files,
    )


async def fetch_repo_snapshot(owner: str, repo: str) -> RepoSnapshot:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "anti-hero-scanner/1.0",
    }
    token = (os.getenv("GITHUB_TOKEN") or "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"

    meta_key = (owner.lower(), repo.lower())
    async with httpx.AsyncClient(headers=headers, follow_redirects=True, trust_env=False) as client:
        cached_meta = _META_ETAG_CACHE.get(meta_key)
        meta_req_headers = {"If-None-Match": cached_meta["etag"]} if cached_meta and cached_meta.get("etag") else {}
        meta_resp = await client.get(
            f"https://api.github.com/repos/{owner}/{repo}",
            headers=meta_req_headers,
            timeout=5.0,
        )
        if meta_resp.status_code == 304 and cached_meta:
            default_branch = cached_meta["default_branch"]
            homepage = cached_meta["homepage"]
        else:
            if meta_resp.status_code == 404:
                raise ValueError("GitHub 레포를 찾을 수 없거나 비공개(Private) 상태야. Public 레포 주소를 확인해줘.")
            if meta_resp.status_code in (403, 429):
                raise ValueError("GitHub API 호출 한도를 초과했어. 잠시 후 다시 시도해줘.")
            if meta_resp.status_code >= 400:
                raise ValueError(f"GitHub 레포 조회에 실패했어 (HTTP {meta_resp.status_code}).")
            meta = meta_resp.json()
            default_branch = meta.get("default_branch") or "main"
            homepage = (meta.get("homepage") or "").strip()
            etag = meta_resp.headers.get("etag")
            if etag:
                _put_bounded_cache(
                    _META_ETAG_CACHE,
                    meta_key,
                    {"etag": etag, "default_branch": default_branch, "homepage": homepage},
                )

        tree_key = (owner.lower(), repo.lower(), default_branch)
        cached_tree = _TREE_ETAG_CACHE.get(tree_key)
        tree_req_headers = {"If-None-Match": cached_tree["etag"]} if cached_tree and cached_tree.get("etag") else {}
        tree_resp = await client.get(
            f"https://api.github.com/repos/{owner}/{repo}/git/trees/{quote(default_branch, safe='/')}?recursive=1",
            headers=tree_req_headers,
            timeout=6.0,
        )

        tree_blobs: Optional[list[tuple[str, int]]] = None
        if tree_resp.status_code == 304 and cached_tree:
            tree_blobs = cached_tree["blobs"]
        elif tree_resp.status_code == 200:
            tree_data = tree_resp.json()
            if not tree_data.get("truncated"):
                tree_blobs = [
                    (item["path"], int(item.get("size") or 0))
                    for item in tree_data.get("tree", [])
                    if item.get("type") == "blob" and item.get("path")
                ]
                tree_etag = tree_resp.headers.get("etag")
                if tree_etag:
                    _put_bounded_cache(
                        _TREE_ETAG_CACHE,
                        tree_key,
                        {"etag": tree_etag, "blobs": tree_blobs},
                    )
        elif tree_resp.status_code in (403, 429):
            raise ValueError("GitHub API 호출 한도를 초과했어. 잠시 후 다시 시도해줘.")

        if tree_blobs is None:
            return await _fetch_via_tarball(client, owner, repo, default_branch, homepage)

        all_paths = tree_blobs[:MAX_LISTED_PATHS]
        candidates: list[tuple[int, int, str, int]] = []
        for rel_path, size in tree_blobs:
            is_manifest = _is_priority_manifest(rel_path)
            if not _can_read_text(rel_path, size, is_manifest):
                continue
            tier = 0 if is_manifest else (2 if _is_test_or_doc_path(rel_path) else 1)
            candidates.append((tier, len(rel_path), rel_path, size))
        candidates.sort()

        selected: list[str] = []
        total_bytes = 0
        for _, _, rel_path, size in candidates:
            if len(selected) >= MAX_FETCH_TEXT_FILES:
                break
            if total_bytes + size > MAX_TOTAL_TEXT_BYTES:
                continue
            selected.append(rel_path)
            total_bytes += size

        sem = asyncio.Semaphore(12)
        text_files: dict[str, str] = {}

        async def _fetch_raw(rel_path: str) -> None:
            raw_url = (
                f"https://raw.githubusercontent.com/{owner}/{repo}/"
                f"{quote(default_branch, safe='/')}/{quote(rel_path, safe='/')}"
            )
            async with sem:
                try:
                    resp = await client.get(raw_url, headers={"Accept": "*/*"}, timeout=5.0)
                    if resp.status_code == 200:
                        raw_bytes = resp.content
                        if len(raw_bytes) <= MAX_SINGLE_TEXT_BYTES and b"\x00" not in raw_bytes[:1024]:
                            text_files[rel_path] = raw_bytes.decode("utf-8", errors="replace")
                except Exception:
                    pass

        if selected:
            await asyncio.gather(*(_fetch_raw(p) for p in selected))

    return RepoSnapshot(
        owner=owner,
        repo=repo,
        homepage=homepage,
        default_branch=default_branch,
        all_paths=all_paths,
        text_files=text_files,
    )


def verify_repo_matches_site(snapshot: RepoSnapshot, fp: dict) -> tuple[bool, str]:
    """Check whether the GitHub repo plausibly corresponds to the scanned live site."""
    host = (fp.get("host") or "").lower().strip()
    if host.startswith("www."):
        host = host[4:]

    # 1. Direct host / CNAME / homepage / config match
    identity_blob = "\n".join(
        [
            snapshot.homepage.lower(),
            *[
                text.lower()
                for path, text in snapshot.text_files.items()
                if posixpath.basename(path).lower() in ("cname", "readme.md", "package.json", "vercel.json", "netlify.toml")
            ],
        ]
    )
    if host and len(host) >= 4 and host in identity_blob:
        return True, "domain"

    norm_repo = re.sub(r"[^a-z0-9]", "", snapshot.repo.lower())
    norm_host = re.sub(r"[^a-z0-9]", "", host)
    if (
        len(norm_repo) >= 4
        and snapshot.repo.lower() not in _GENERIC_REPO_NAMES
        and norm_repo in norm_host
    ):
        return True, "repo_name"

    searchable = "\n".join(
        [*(p.lower() for p, _ in snapshot.all_paths), *(t.lower() for t in snapshot.text_files.values())]
    )

    # 2. Exact title / og:title or custom 1st-party API path match
    for title_key in ("title", "og_title"):
        t = (fp.get(title_key) or "").strip()
        if len(t) >= 4 and t.lower() not in _GENERIC_TITLES and t.lower() in searchable:
            return True, title_key

    for api_path in fp.get("api_paths") or []:
        ap = (api_path or "").strip().lower()
        if len(ap) >= 6 and ap not in ("/api/health", "/health") and ap in searchable:
            return True, "api_path"

    # 3. Distinctive UI/content/asset token overlap (tolerant to commit drift)
    signals: list[str] = []
    seen_sig: set[str] = set()
    raw_chunks = [
        fp.get("title") or "",
        fp.get("og_title") or "",
        *(fp.get("headings") or []),
        *(fp.get("button_texts") or []),
    ]
    for chunk in raw_chunks:
        for tok in _TOKEN_RE.findall(str(chunk)):
            low = tok.lower()
            if low in _STOPWORDS or low in seen_sig:
                continue
            seen_sig.add(low)
            signals.append(low)
            if len(signals) >= 25:
                break
        if len(signals) >= 25:
            break

    for asset in fp.get("asset_names") or []:
        low = str(asset).strip().lower()
        if len(low) >= 4 and low not in seen_sig:
            seen_sig.add(low)
            signals.append(low)
            if len(signals) >= 30:
                break

    if not signals:
        has_web = any(
            posixpath.splitext(p.lower())[1] in (".html", ".tsx", ".jsx", ".vue", ".svelte", ".css")
            for p, _ in snapshot.all_paths
        )
        return (True, "empty_site_fallback") if has_web else (False, "no_web_files")

    matched = sum(1 for sig in signals if sig in searchable)
    if matched >= 4 or (matched >= 2 and (matched / len(signals)) >= 0.25):
        return True, f"content:{matched}/{len(signals)}"
    return False, f"mismatch:{matched}/{len(signals)}"


def _check_gh01_secrets(snapshot: RepoSnapshot) -> CheckFinding:
    env_files = []
    for path, _ in snapshot.all_paths:
        base = posixpath.basename(path).lower()
        if base == ".env" or (base.startswith(".env.") and not any(s in base for s in ("example", "sample", "template", "schema"))):
            env_files.append(path)

    leaks: list[str] = []
    first_selector: Optional[str] = env_files[0] if env_files else None
    for path in env_files[:3]:
        leaks.append(f"커밋된 환경파일 `{path}`")

    for path, text in snapshot.text_files.items():
        if _is_test_or_doc_path(path):
            continue
        for lineno, line in enumerate(text.splitlines(), start=1):
            low = line.lower()
            if any(h in low for h in _PLACEHOLDER_HINTS):
                continue
            for label, pat in _SECRET_PATTERNS:
                m = pat.search(line)
                if m:
                    leaks.append(f"{label}({_mask_secret(m.group(0))}) @ {path}:{lineno}")
                    if first_selector is None:
                        first_selector = f"{path}:{lineno}"
                    break
            else:
                jm = _JWT_RE.search(line)
                if jm and "service_role" in low:
                    leaks.append(f"Supabase service_role JWT @ {path}:{lineno}")
                    if first_selector is None:
                        first_selector = f"{path}:{lineno}"
            if len(leaks) >= 6:
                break
        if len(leaks) >= 6:
            break

    if leaks:
        return CheckFinding(
            code="GH-01",
            passed=False,
            severity="critical",
            title="레포 시크릿·.env 커밋 노출",
            detail=f"GitHub 레포에서 민감 파일·키 {len(leaks)}건 발견: " + ", ".join(leaks[:3]),
            metric=f"{len(leaks)}건 노출",
            evidence_selector=first_selector,
        )
    return CheckFinding(
        code="GH-01",
        passed=True,
        severity="critical",
        title="레포 시크릿·.env 커밋 노출",
        detail="커밋된 .env 파일이나 하드코딩된 고신뢰 API 키가 발견되지 않았습니다.",
    )


def _resolve_relative_import(from_path: str, spec: str, path_set: set[str]) -> Optional[str]:
    base_dir = posixpath.dirname(from_path)
    joined = posixpath.normpath(posixpath.join(base_dir, spec))
    candidates = [
        joined,
        *(f"{joined}{ext}" for ext in (".ts", ".tsx", ".js", ".jsx", ".mjs", ".css", ".scss", ".vue", ".svelte")),
        *(f"{joined}/index{ext}" for ext in (".ts", ".tsx", ".js", ".jsx")),
    ]
    for cand in candidates:
        if cand in path_set:
            return cand
    return None


def _check_gh02_bloat(snapshot: RepoSnapshot) -> CheckFinding:
    junk: list[str] = []
    referenced_large: list[str] = []
    first_selector: Optional[str] = None
    seen_junk_dirs: set[str] = set()
    all_code_blob = "\n".join(snapshot.text_files.values())

    for path, size in snapshot.all_paths:
        low = path.lower()
        parts = low.split("/")
        hit_dir = next((d for d in ("node_modules", "__pycache__", ".venv", "venv") if d in parts[:-1]), None)
        if hit_dir:
            if hit_dir not in seen_junk_dirs:
                seen_junk_dirs.add(hit_dir)
                junk.append(f"커밋된 `{hit_dir}/`")
                first_selector = first_selector or path
            continue
        base = parts[-1]
        if (
            base in (".ds_store", "thumbs.db")
            or base.endswith((".bak", ".orig", ".tmp", ".log"))
            or re.search(r"[-_](?:old|backup|copy)\.[a-z0-9]+$", base)
        ):
            junk.append(path)
            first_selector = first_selector or path
        elif size > 1_500_000 and not base.endswith((".mp4", ".webm", ".woff2")):
            orig_base = posixpath.basename(path)
            _, ext = posixpath.splitext(base)
            size_mb = round(size / 1_048_576, 1)
            if ext in _PROTECTED_ARTIFACT_EXTS or orig_base in all_code_blob:
                referenced_large.append(f"`{path}`({size_mb}MB)")
            else:
                junk.append(f"미참조 대용량 파일 `{path}`({size_mb}MB)")
                first_selector = first_selector or path

    # Orphan source file detection inside src/
    all_text_paths = set(snapshot.text_files.keys())
    src_modules = [
        p for p in all_text_paths
        if "/src/" in f"/{p.lower()}"
        and posixpath.splitext(p.lower())[1] in (".ts", ".tsx", ".js", ".jsx", ".vue", ".svelte")
        and not _is_test_or_doc_path(p)
        and not p.lower().endswith(".d.ts")
    ]
    referenced: set[str] = set()
    for p, text in snapshot.text_files.items():
        for m in _IMPORT_SPEC_RE.finditer(text):
            spec = next((g for g in m.groups() if g), "")
            if spec.startswith("."):
                resolved = _resolve_relative_import(p, spec, all_text_paths)
                if resolved:
                    referenced.add(resolved)
        for m in _CSS_IMPORT_RE.finditer(text):
            spec = m.group(1)
            if spec.startswith("."):
                resolved = _resolve_relative_import(p, spec, all_text_paths)
                if resolved:
                    referenced.add(resolved)

    orphans: list[str] = []
    if len(src_modules) >= 3:
        for mod in src_modules:
            if mod in referenced:
                continue
            low_mod = mod.lower()
            stem = posixpath.splitext(posixpath.basename(mod))[0]
            stem_low = stem.lower()
            if (
                stem_low in _ENTRY_BASENAMES
                or ".config." in low_mod
                or ".worker." in low_mod
                or stem_low in ("sw", "service-worker", "serviceworker")
                or any(seg in low_mod.split("/") for seg in ("scripts", "tools", "migrations"))
                or stem_low.startswith(("build_", "train_", "seed", "dev_"))
                or _STANDALONE_SCRIPT_RE.search(snapshot.text_files.get(mod, ""))
            ):
                continue
            # Also allow alias imports (@/components/Foo -> "components/Foo" or "/Foo")
            no_ext = posixpath.splitext(mod)[0]
            tail = no_ext.split("src/", 1)[-1] if "src/" in no_ext else no_ext
            if tail in all_code_blob or f"/{stem}'" in all_code_blob or f'/{stem}"' in all_code_blob:
                continue
            orphans.append(mod)
            first_selector = first_selector or mod

    total_issues = len(junk) + len(orphans)
    if total_issues > 0:
        parts_msg: list[str] = []
        if junk:
            parts_msg.append(f"불필요/백업 파일 {len(junk)}건({', '.join(junk[:3])})")
        if orphans:
            parts_msg.append(f"어디서도 import 안 된 고아 파일 {len(orphans)}건({', '.join(orphans[:3])})")
        note = (
            f" (※ 실사용 대용량 파일 {len(referenced_large)}건은 보존·삭제 대상 제외, Git LFS 분리 권장)"
            if referenced_large
            else ""
        )
        return CheckFinding(
            code="GH-02",
            passed=False,
            axis="hygiene",
            severity="info",
            title="불필요한 파일·커밋 쓰레기",
            detail=" / ".join(parts_msg) + note,
            metric=f"정리 후보 {total_issues}건",
            evidence_selector=first_selector,
        )
    pass_detail = "커밋된 빌드·백업 쓰레기나 미사용 고아 파일이 포착되지 않았습니다."
    if referenced_large:
        pass_detail += f" (실사용 대용량 파일 {len(referenced_large)}건은 보존·삭제 대상 제외, Git LFS 분리 권장)"
    return CheckFinding(
        code="GH-02",
        passed=True,
        axis="hygiene",
        severity="info",
        title="불필요한 파일·커밋 쓰레기",
        detail=pass_detail,
    )


def _check_gh03_packages_and_logs(snapshot: RepoSnapshot) -> CheckFinding:
    pkg_candidates = [
        p for p in snapshot.text_files
        if posixpath.basename(p).lower() == "package.json"
        and p.count("/") <= 2
    ]
    unused_pkgs: list[str] = []
    first_selector: Optional[str] = None

    code_corpus = "\n".join(
        text for path, text in snapshot.text_files.items()
        if posixpath.basename(path).lower() != "package.json"
    )

    for pkg_path in pkg_candidates[:2]:
        try:
            data = json.loads(snapshot.text_files[pkg_path])
        except Exception:
            continue
        deps = data.get("dependencies")
        if not isinstance(deps, dict):
            continue
        for pkg_name in deps:
            if pkg_name in _IGNORED_PACKAGES or pkg_name.startswith("@types/"):
                continue
            if pkg_name not in code_corpus:
                unused_pkgs.append(pkg_name)
                first_selector = first_selector or pkg_path

    log_count = 0
    top_log_file: Optional[str] = None
    top_log_hits = 0
    sensitive_log_hits: list[str] = []
    _CONSOLE_SENSITIVE_RE = re.compile(
        r"\bconsole\.(?:log|info|debug|warn)\s*\([^)\n]{0,220}\b(?:token|secret|password|passwd|apikey|api_key|jwt|session|cookie|credential|private_key)\b",
        re.IGNORECASE,
    )
    for path, text in snapshot.text_files.items():
        if _is_test_or_doc_path(path):
            continue
        if posixpath.splitext(path.lower())[1] not in (".ts", ".tsx", ".js", ".jsx", ".vue", ".svelte"):
            continue
        hits = len(_CONSOLE_LOG_RE.findall(text))
        if hits > 0:
            log_count += hits
            if hits > top_log_hits:
                top_log_hits = hits
                top_log_file = path
        for lineno, line in enumerate(text.splitlines(), start=1):
            if _CONSOLE_SENSITIVE_RE.search(line) and "mask" not in line.lower():
                sensitive_log_hits.append(f"{path}:{lineno}")

    if sensitive_log_hits:
        parts_msg = [f"민감 변수(token/secret/password 등) `console.log` 출력 {len(sensitive_log_hits)}곳({', '.join(sensitive_log_hits[:2])})"]
        if unused_pkgs:
            parts_msg.append(f"미사용 의존성 {len(unused_pkgs)}개")
        return CheckFinding(
            code="GH-03",
            passed=False,
            axis="release",
            severity="warning",
            title="console.log 민감 정보 출력 위험",
            detail=" · ".join(parts_msg),
            metric=f"민감 로그 {len(sensitive_log_hits)}건",
            evidence_selector=sensitive_log_hits[0],
        )

    reasons: list[str] = []
    if unused_pkgs:
        reasons.append(f"미사용 의존성 {len(unused_pkgs)}개({', '.join(unused_pkgs[:4])})")
    if log_count >= 10:
        reasons.append(f"`console.log` {log_count}건(최다: {top_log_file})")
        first_selector = first_selector or top_log_file

    if reasons:
        return CheckFinding(
            code="GH-03",
            passed=False,
            axis="hygiene",
            severity="info",
            title="미사용 패키지·디버그 로그",
            detail=" · ".join(reasons),
            metric=f"패키지 {len(unused_pkgs)} · 로그 {log_count}",
            evidence_selector=first_selector,
        )
    return CheckFinding(
        code="GH-03",
        passed=True,
        axis="hygiene",
        severity="info",
        title="미사용 패키지·디버그 로그",
        detail=f"미사용 패키지 0개 · console.log {log_count}건으로 양호합니다.",
        metric=f"로그 {log_count}건",
    )


_CLIENT_NET_CALL_RE = re.compile(r"\b(?:fetch|axios\.[a-z]+|new\s+WebSocket)\s*\(", re.IGNORECASE)
_ENV_FALLBACK_RE = re.compile(r"(?:import\.meta\.env|process\.env|\|\||\?\?)")


def _check_gh04_prod_remnants(snapshot: RepoSnapshot) -> CheckFinding:
    localhost_hits: list[str] = []
    client_net_localhost: list[str] = []
    lorem_hits: list[str] = []
    todo_count = 0
    first_selector: Optional[str] = None

    for path, text in snapshot.text_files.items():
        if _is_test_or_doc_path(path):
            continue
        low_path = path.lower()
        base_path = posixpath.basename(low_path)
        if ".config." in low_path or base_path.startswith("dev_"):
            continue
        ext = posixpath.splitext(low_path)[1]
        if ext not in (".ts", ".tsx", ".js", ".jsx", ".py", ".vue", ".svelte", ".html"):
            continue
        is_client = _is_client_source(path)
        lines = text.splitlines()
        for idx, line in enumerate(lines):
            lineno = idx + 1
            low = line.lower()
            if _LOCALHOST_RE.search(line):
                ctx_window = "\n".join(lines[max(0, idx - 8) : idx + 1]).lower()
                is_cors_or_allowed = any(h in low for h in _LOCALHOST_ALLOW_HINTS) or any(
                    c in ctx_window for c in ("allow_origins", "cors_origins", "allowed_origins", "corsmiddleware")
                )
                if not is_cors_or_allowed:
                    loc_str = f"{path}:{lineno}"
                    if is_client and _CLIENT_NET_CALL_RE.search(line) and not _ENV_FALLBACK_RE.search(line):
                        client_net_localhost.append(loc_str)
                    else:
                        localhost_hits.append(loc_str)
                    first_selector = first_selector or loc_str
            if "lorem ipsum" in low:
                lorem_hits.append(f"{path}:{lineno}")
                first_selector = first_selector or f"{path}:{lineno}"
            todo_count += len(_TODO_RE.findall(line))

    if lorem_hits or client_net_localhost:
        parts = []
        if client_net_localhost:
            parts.append(f"클라이언트 요청 `localhost` 하드코딩 {len(client_net_localhost)}곳({', '.join(client_net_localhost[:2])})")
        if lorem_hits:
            parts.append(f"Lorem ipsum 더미 {len(lorem_hits)}곳")
        if localhost_hits:
            parts.append(f"기타 `localhost` 참고 {len(localhost_hits)}곳")
        return CheckFinding(
            code="GH-04",
            passed=False,
            axis="release",
            severity="warning",
            title="프로덕션 코드 내 localhost·더미 노출",
            detail=" · ".join(parts),
            metric=f"로컬/더미 {len(client_net_localhost) + len(lorem_hits)}곳",
            evidence_selector=first_selector,
        )

    hygiene_reasons: list[str] = []
    if localhost_hits:
        hygiene_reasons.append(f"개발용 `localhost` {len(localhost_hits)}곳({', '.join(localhost_hits[:2])})")
    if todo_count >= 5:
        hygiene_reasons.append(f"`TODO/FIXME` {todo_count}개")
    if hygiene_reasons:
        return CheckFinding(
            code="GH-04",
            passed=False,
            axis="hygiene",
            severity="info",
            title="개발용 localhost·TODO 참고",
            detail=" · ".join(hygiene_reasons) + " (개발 중 유지 가능, 배포 전 정리 권장)",
            metric=f"localhost {len(localhost_hits)} · TODO {todo_count}",
            evidence_selector=first_selector,
        )
    return CheckFinding(
        code="GH-04",
        passed=True,
        axis="release",
        severity="warning",
        title="프로덕션 잔재물(더미·localhost)",
        detail="노출된 더미 텍스트나 불필요한 로컬 하드코딩이 없습니다.",
    )


def _check_gh05_code_risks(snapshot: RepoSnapshot) -> CheckFinding:
    critical_hits: list[str] = []
    client_warnings: list[str] = []
    monster_hits: list[str] = []
    first_selector: Optional[str] = None

    for path, text in snapshot.text_files.items():
        if _is_test_or_doc_path(path):
            continue
        ext = posixpath.splitext(path.lower())[1]
        if ext not in (".ts", ".tsx", ".js", ".jsx", ".py", ".vue", ".svelte"):
            continue
        lines = text.splitlines()
        if len(lines) >= 600:
            monster_hits.append(f"비대 단일 파일 `{path}`({len(lines)}줄)")
            first_selector = first_selector or path

        if _is_client_source(path):
            if "dangerouslyAllowBrowser" in text and "true" in text:
                critical_hits.append(f"`dangerouslyAllowBrowser: true` @ {path}")
                first_selector = path
            if "service_role" in text and ("supabase" in text.lower() or "createclient" in text.lower()):
                critical_hits.append(f"클라이언트 코드 내 `service_role` 참조 @ {path}")
                first_selector = path
            if "dangerouslySetInnerHTML" in text:
                client_warnings.append(f"`dangerouslySetInnerHTML` @ {path}")
                first_selector = first_selector or path
            if re.search(r"\beval\s*\(|new\s+Function\s*\(", text):
                client_warnings.append(f"동적 코드 실행(`eval`/`Function`) @ {path}")
                first_selector = first_selector or path

    warning_hits = client_warnings + monster_hits
    if critical_hits:
        all_msgs = critical_hits + warning_hits
        return CheckFinding(
            code="GH-05",
            passed=False,
            severity="critical",
            title="바이브코딩 구조·코드 위험",
            detail=" / ".join(all_msgs[:3]),
            metric=f"위험 {len(all_msgs)}건",
            evidence_selector=first_selector,
        )
    if client_warnings:
        return CheckFinding(
            code="GH-05",
            passed=False,
            severity="warning",
            title="바이브코딩 구조·코드 위험",
            detail=" / ".join(warning_hits[:3]),
            metric=f"주의 {len(warning_hits)}건",
            evidence_selector=first_selector,
        )
    if monster_hits:
        return CheckFinding(
            code="GH-05",
            passed=False,
            axis="hygiene",
            severity="info",
            title="비대 단일 파일·모듈 분리 권장",
            detail=" / ".join(monster_hits[:3]),
            metric=f"비대 파일 {len(monster_hits)}개",
            evidence_selector=first_selector,
        )
    return CheckFinding(
        code="GH-05",
        passed=True,
        severity="warning",
        title="바이브코딩 구조·코드 위험",
        detail="과대 단일 파일(600줄+)이나 위험한 브라우저 SDK·HTML 삽입 패턴이 없습니다.",
    )


def collect_protected_assets(snapshot: RepoSnapshot) -> list[str]:
    """Collect live model, infra, workflow, migration, and oversized paths for DO_NOT_TOUCH."""
    protected: list[str] = []
    seen: set[str] = set()

    def _add(p: str) -> None:
        if p and p not in seen and len(protected) < 12:
            seen.add(p)
            protected.append(p)

    for path, _ in snapshot.all_paths:
        low = path.lower()
        base = posixpath.basename(low)
        _, ext = posixpath.splitext(base)
        if ext in _PROTECTED_ARTIFACT_EXTS:
            _add(path)
        elif low.startswith(".github/workflows/") or base in ("dockerfile", "docker-compose.yml", "docker-compose.yaml"):
            _add(path)
        elif "/migrations/" in f"/{low}" or base.startswith("build_"):
            _add(path)

    for path, text in snapshot.text_files.items():
        if not _is_test_or_doc_path(path) and len(text.splitlines()) >= 600:
            _add(path)

    return protected


_SQL_CREATE_TABLE_RE = re.compile(
    r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:([a-zA-Z0-9_\"']+)\.)?([a-zA-Z0-9_\"']+)",
    re.IGNORECASE,
)
_SQL_ENABLE_RLS_RE = re.compile(
    r"ALTER\s+TABLE\s+(?:ONLY\s+)?(?:[a-zA-Z0-9_\"']+\.)?([a-zA-Z0-9_\"']+)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY",
    re.IGNORECASE,
)
_SQL_POLICY_OPEN_RE = re.compile(
    r"CREATE\s+POLICY\s+[^\n;]+\bON\s+(?:[a-zA-Z0-9_\"']+\.)?([a-zA-Z0-9_\"']+)[^;]*?\b(?:FOR\s+(ALL|INSERT|UPDATE|DELETE)\b[^;]*)?\bUSING\s*\(\s*true\s*\)",
    re.IGNORECASE | re.DOTALL,
)
_SQL_USER_METADATA_POLICY_RE = re.compile(
    r"CREATE\s+POLICY\b[\s\S]{0,400}?(?:raw_user_meta_data|auth\.jwt\(\)\s*->\s*'user_metadata')",
    re.IGNORECASE,
)
_SENSITIVE_TABLES = {"users", "profiles", "orders", "payments", "messages", "customers", "billing", "tokens", "accounts"}

_LLM_SDK_RE = re.compile(
    r"\b(?:openai|@anthropic-ai/sdk|google\.genai|@google/genai|generateText|streamText|chat\.completions\.create|messages\.create|generate_content)\b"
)
_API_ROUTE_RE = re.compile(
    r"(?:export\s+async\s+function\s+(?:POST|GET|PUT)|@(?:app|router)\.(?:post|get|put)\(|(?:app|router)\.(?:post|get)\(|Deno\.serve\()"
)
_ROUTE_GUARD_RE = re.compile(
    r"\b(?:auth|getUser|getServerSession|current_user|Depends|Authorization|x-api-key|session|rate_limit|ratelimit|Ratelimit|slowapi|limiter|quota|guard|semaphore|jwt|verify_token)\b",
    re.IGNORECASE,
)
_USE_EFFECT_CALL_RE = re.compile(r"\buseEffect\s*\(")
_FETCH_CALL_RE = re.compile(r"\bfetch\s*\(")
_STATE_SETTER_RE = re.compile(r"\b(?:set[A-Z][A-Za-z0-9_]*|dispatch)\b")
_REF_GUARD_RE = re.compile(r"\b\w*Ref\.current\b|\.current\s*=")
_STATIC_FETCH_ARG_RE = re.compile(
    r"""^\s*(['"`])((?:/|\.\.?/)(?!/)[^'"`\s?#$]*?\.(?:json|csv|txt|xml|svg|md|wasm)(?:[?#][^'"`]*)?)\1"""
)


def _skip_js_comment_or_string(text: str, i: int) -> int:
    n = len(text)
    ch = text[i]
    if ch == "/" and i + 1 < n:
        nxt = text[i + 1]
        if nxt == "/":
            nl = text.find("\n", i + 2)
            return n if nl == -1 else nl + 1
        if nxt == "*":
            end = text.find("*/", i + 2)
            return n if end == -1 else end + 2
    if ch in ("'", '"', "`"):
        quote = ch
        j = i + 1
        while j < n:
            if text[j] == "\\":
                j += 2
                continue
            if quote == "`" and text[j] == "$" and j + 1 < n and text[j + 1] == "{":
                # Skip balanced template interpolation ${...}
                j += 2
                depth = 1
                while j < n and depth > 0:
                    if text[j] in ("'", '"', "`"):
                        j = _skip_js_comment_or_string(text, j)
                        continue
                    if text[j] == "{":
                        depth += 1
                    elif text[j] == "}":
                        depth -= 1
                    j += 1
                continue
            if text[j] == quote:
                return j + 1
            j += 1
        return n
    return -1


def _line_has_line_comment_before(text: str, pos: int) -> bool:
    line_start = text.rfind("\n", 0, pos) + 1
    prefix = text[line_start:pos]
    in_q: str | None = None
    k = 0
    while k < len(prefix) - 1:
        ch = prefix[k]
        if in_q:
            if ch == "\\":
                k += 2
                continue
            if ch == in_q:
                in_q = None
        else:
            if ch in ("'", '"', "`"):
                in_q = ch
            elif ch == "/" and prefix[k + 1] == "/":
                return True
        k += 1
    return False


def _extract_unbounded_use_effect_bodies(text: str) -> list[str]:
    """Return callback bodies of useEffect(...) calls that truly omit the 2nd deps argument."""
    bodies: list[str] = []
    n = len(text)
    for m in _USE_EFFECT_CALL_RE.finditer(text):
        start = m.start()
        if start > 0 and text[start - 1] == ".":
            continue
        if _line_has_line_comment_before(text, start):
            continue
        j = m.end()
        paren_depth = 1
        brace_depth = 0
        bracket_depth = 0
        top_commas = 0
        has_second_arg = False
        while j < n and paren_depth > 0:
            sk = _skip_js_comment_or_string(text, j)
            if sk != -1:
                if top_commas >= 1 and not text[j:sk].startswith("//") and not text[j:sk].startswith("/*"):
                    has_second_arg = True
                j = sk
                continue
            ch = text[j]
            if top_commas >= 1 and not ch.isspace() and not (ch == ")" and paren_depth == 1):
                has_second_arg = True
            if ch == "(":
                paren_depth += 1
            elif ch == ")":
                if paren_depth == 1:
                    break
                paren_depth -= 1
            elif ch == "{":
                brace_depth += 1
            elif ch == "}":
                brace_depth = max(0, brace_depth - 1)
            elif ch == "[":
                bracket_depth += 1
            elif ch == "]":
                bracket_depth = max(0, bracket_depth - 1)
            elif ch == "," and paren_depth == 1 and brace_depth == 0 and bracket_depth == 0:
                top_commas += 1
            j += 1
        if paren_depth == 1 and j < n and not has_second_arg:
            bodies.append(text[m.end() : j])
    return bodies


def _has_dynamic_network_call(body: str) -> bool:
    if _REF_GUARD_RE.search(body):
        return False
    has_net = "axios." in body or "supabase.from(" in body
    if not has_net:
        for m in _FETCH_CALL_RE.finditer(body):
            arg_tail = body[m.end() : m.end() + 200]
            if _STATIC_FETCH_ARG_RE.match(arg_tail):
                continue
            has_net = True
            break
    if not has_net:
        return False
    if not _STATE_SETTER_RE.search(body):
        return False
    if "addEventListener(" in body and body.count("addEventListener(") >= body.count("fetch(") + body.count("axios.") + body.count("supabase.from("):
        return False
    return True
_ADMIN_MUTATION_RE = re.compile(r"""\.update\(\s*\{[^}]*\b(?:is_admin|role\s*:\s*['"]admin['"])""")
_PG_SECRET_PATTERNS = (
    ("Stripe Live Secret", re.compile(r"\b(?:sk_live|rk_live)_[A-Za-z0-9]{16,}\b")),
    ("Toss Secret Key", re.compile(r"\b(?:live_sk|live_gsk|test_sk|test_gsk)_[A-Za-z0-9]{10,}\b")),
)
_PG_TEST_PATTERNS = (
    ("Stripe Test Key", re.compile(r"\bpk_test_[A-Za-z0-9]{16,}\b")),
    ("Toss Test Client Key", re.compile(r"\b(?:test_ck|test_gck)_[A-Za-z0-9]{10,}\b")),
    ("PortOne/Kakao Test CID", re.compile(r"\b(?:TC0ONETIME|INIpayTest)\b")),
)


def _check_lk07_supabase_rls(snapshot: RepoSnapshot) -> CheckFinding:
    sql_files = {p: t for p, t in snapshot.text_files.items() if p.lower().endswith(".sql")}
    if not sql_files:
        return CheckFinding(
            code="LK-07",
            passed=True,
            status="na",
            severity="critical",
            title="Supabase SQL RLS 누락",
            detail="레포 내 SQL 마이그레이션 파일이 없어 RLS 검사 대상이 아닙니다.",
        )

    created_tables: list[tuple[str, str]] = []
    rls_enabled: set[str] = set()
    open_policies: list[str] = []
    first_sel = None

    for _path, text in sql_files.items():
        for m in _SQL_ENABLE_RLS_RE.finditer(text):
            rls_enabled.add(m.group(1).strip('"\'').lower())

    for path, text in sql_files.items():
        for m in _SQL_CREATE_TABLE_RE.finditer(text):
            schema = (m.group(1) or "public").strip('"\'').lower()
            tbl = m.group(2).strip('"\'').lower()
            if schema in ("auth", "storage", "realtime", "vault") or tbl in ("_prisma_migrations", "schema_migrations"):
                continue
            created_tables.append((tbl, path))
        for m in _SQL_POLICY_OPEN_RE.finditer(text):
            tbl = m.group(1).strip('"\'').lower()
            op = (m.group(2) or "").upper()
            if op in ("ALL", "INSERT", "UPDATE", "DELETE") or tbl in _SENSITIVE_TABLES:
                open_policies.append(f"{tbl}({op or 'SELECT'} USING true) @ {path}")
                first_sel = first_sel or path
        if _SQL_USER_METADATA_POLICY_RE.search(text):
            open_policies.append(f"변조 가능한 user_metadata 기반 RLS 정책 @ {path}")
            first_sel = first_sel or path

    if not created_tables and not open_policies:
        return CheckFinding(
            code="LK-07",
            passed=True,
            status="na",
            severity="critical",
            title="Supabase SQL RLS 누락",
            detail="검사 대상 public CREATE TABLE 정의가 없습니다.",
        )

    missing_rls: list[str] = []
    for tbl, path in created_tables:
        if tbl not in rls_enabled:
            missing_rls.append(f"`{tbl}` @ {path}")
            first_sel = first_sel or path

    issues = missing_rls + open_policies
    if issues:
        return CheckFinding(
            code="LK-07",
            passed=False,
            severity="critical",
            title="Supabase SQL RLS 누락",
            detail="비인증 DB 노출 위험: " + ", ".join(issues[:3]),
            metric=f"RLS 결함 {len(issues)}건",
            evidence_selector=first_sel,
        )

    return CheckFinding(
        code="LK-07",
        passed=True,
        severity="critical",
        title="Supabase SQL RLS 누락",
        detail="모든 테이블에 ENABLE ROW LEVEL SECURITY가 적용되어 있습니다.",
    )


def _check_lk08_ai_proxy_and_loops(snapshot: RepoSnapshot) -> CheckFinding:
    unauth_routes: list[str] = []
    loop_effects: list[str] = []
    saw_target = False
    first_sel = None

    for path, text in snapshot.text_files.items():
        if _is_test_or_doc_path(path):
            continue
        low = path.lower()
        ext = posixpath.splitext(low)[1]
        if ext not in (".ts", ".tsx", ".js", ".jsx", ".py"):
            continue

        is_route_file = (
            "/api/" in f"/{low}"
            or "route." in posixpath.basename(low)
            or "routes" in low
            or "router" in low
            or posixpath.basename(low) == "main.py"
        )
        if is_route_file and _LLM_SDK_RE.search(text) and _API_ROUTE_RE.search(text):
            saw_target = True
            if not _ROUTE_GUARD_RE.search(text):
                unauth_routes.append(path)
                first_sel = first_sel or path

        if _is_client_source(path) and "useEffect" in text:
            saw_target = True
            for body in _extract_unbounded_use_effect_bodies(text):
                if _has_dynamic_network_call(body):
                    loop_effects.append(path)
                    first_sel = first_sel or path
                    break

    if unauth_routes:
        return CheckFinding(
            code="LK-08",
            passed=False,
            severity="critical",
            title="무인증 AI 프록시·과금 루프",
            detail=f"인증·Rate Limit 없는 LLM API 라우트 {len(unauth_routes)}건({', '.join(unauth_routes[:2])})",
            metric="무인증 LLM 라우트",
            evidence_selector=first_sel,
        )
    if loop_effects:
        return CheckFinding(
            code="LK-08",
            passed=False,
            severity="warning",
            title="무인증 AI 프록시·과금 루프",
            detail=f"의존성 배열 없는 useEffect 네트워크 호출({', '.join(loop_effects[:2])}) — 무한 호출 위험",
            metric="useEffect 루프 위험",
            evidence_selector=first_sel,
        )
    if not saw_target:
        return CheckFinding(
            code="LK-08",
            passed=True,
            status="na",
            severity="critical",
            title="무인증 AI 프록시·과금 루프",
            detail="LLM API 라우트나 useEffect 네트워크 루프 패턴이 없습니다.",
        )
    return CheckFinding(
        code="LK-08",
        passed=True,
        severity="critical",
        title="무인증 AI 프록시·과금 루프",
        detail="LLM API 라우트 인증/제한 가드 및 useEffect 의존성 설정이 양호합니다.",
    )


def _check_lk09_repo_admin_tampering(snapshot: RepoSnapshot) -> CheckFinding:
    hits: list[str] = []
    for path, text in snapshot.text_files.items():
        if not _is_client_source(path):
            continue
        if _ADMIN_MUTATION_RE.search(text):
            hits.append(path)
    if hits:
        return CheckFinding(
            code="LK-09",
            passed=False,
            severity="critical",
            title="숨김 어드민·권한 변조 위험",
            detail=f"클라이언트 코드에서 직접 관리자 권한(is_admin/role)을 수정합니다: {', '.join(hits[:2])}",
            metric="클라이언트 권한 변경",
            evidence_selector=hits[0],
        )
    return CheckFinding(
        code="LK-09",
        passed=True,
        status="na",
        severity="critical",
        title="숨김 어드민·권한 변조 위험",
        detail="클라이언트 코드 내 직접적인 관리자 권한 변조 패턴이 없습니다.",
    )


def _check_lk10_repo_pg_keys(snapshot: RepoSnapshot) -> CheckFinding:
    secrets: list[str] = []
    tests: list[str] = []
    saw_pg = False
    has_confirm = False
    has_toss_req = False
    first_sel = None

    for path, text in snapshot.text_files.items():
        if _is_test_or_doc_path(path):
            continue
        ext = posixpath.splitext(path.lower())[1]
        if ext not in (".ts", ".tsx", ".js", ".jsx", ".py", ".vue", ".svelte", ".env"):
            continue
        if "/v1/payments/confirm" in text or "payments.confirm" in text:
            has_confirm = True
        if "requestPayment" in text and ("tosspayments" in text.lower() or "loadtosspayments" in text.lower()):
            has_toss_req = True
            saw_pg = True
            first_sel = first_sel or path

        for lineno, line in enumerate(text.splitlines(), start=1):
            low = line.lower()
            if any(h in low for h in _PLACEHOLDER_HINTS):
                continue
            for label, pat in _PG_SECRET_PATTERNS:
                m = pat.search(line)
                if m:
                    saw_pg = True
                    secrets.append(f"{label}({_mask_secret(m.group(0))}) @ {path}:{lineno}")
                    first_sel = first_sel or f"{path}:{lineno}"
            if any(h in low for h in ("env", "||", "??", "fallback", "dev")):
                continue
            for label, pat in _PG_TEST_PATTERNS:
                if pat.search(line):
                    saw_pg = True
                    tests.append(f"{label} @ {path}:{lineno}")
                    first_sel = first_sel or f"{path}:{lineno}"

    if secrets:
        return CheckFinding(
            code="LK-10",
            passed=False,
            severity="critical",
            title="결제(PG) 시크릿·테스트 키 결함",
            detail="소스 내 PG 시크릿 키 노출: " + ", ".join(secrets[:2]),
            metric="PG 시크릿 노출",
            evidence_selector=first_sel,
        )

    warnings = list(tests)
    if has_toss_req and not has_confirm:
        warnings.append("토스 requestPayment가 있으나 서버 /v1/payments/confirm 승인 검증이 안 보임")

    if warnings:
        return CheckFinding(
            code="LK-10",
            passed=False,
            severity="warning",
            title="결제(PG) 시크릿·테스트 키 결함",
            detail=" · ".join(warnings[:2]),
            metric=f"결제 주의 {len(warnings)}건",
            evidence_selector=first_sel,
        )
    if not saw_pg:
        return CheckFinding(
            code="LK-10",
            passed=True,
            status="na",
            severity="warning",
            title="결제(PG) 시크릿·테스트 키 결함",
            detail="레포 내 PG 연동이나 테스트 키가 감지되지 않았습니다.",
        )
    return CheckFinding(
        code="LK-10",
        passed=True,
        severity="warning",
        title="결제(PG) 시크릿·테스트 키 결함",
        detail="결제 키 분리 및 서버 승인 구조가 양호합니다.",
    )


_USE_SERVER_RE = re.compile(r"""^\s*['"]use server['"]\s*;?""", re.MULTILINE)
_SERVER_ACTION_MUTATION_RE = re.compile(
    r"""(?:\.\s*(?:insert|update|delete|upsert|create|createMany|updateMany|deleteMany)\s*\(|(?:INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b|stripe\.\w+\.\w+|/v1/payments/confirm)""",
    re.IGNORECASE,
)
_SERVER_ACTION_AUTH_RE = re.compile(
    r"""\b(?:auth\s*\(|getUser\s*\(|getSession\s*\(|getServerSession\s*\(|currentUser\s*\(|requireAuth\s*\(|verifySession\s*\(|validateRequest\s*\(|getAuth\s*\(|cookies\s*\(\)|session\??\.user\b|userId\b)"""
)
_PUBLIC_ACTION_HINT_RE = re.compile(
    r"""(?:login|signin|sign-in|signup|sign-up|register|waitlist|contact|newsletter|subscribe|feedback|auth\.ts|auth-actions)""",
    re.IGNORECASE,
)


def _check_lk11_server_actions_auth(snapshot: RepoSnapshot) -> CheckFinding:
    """LK-11: Detect Next.js 'use server' mutating Server Actions without session/auth verification."""
    hits: list[str] = []
    saw_mutating = False

    for path, text in snapshot.text_files.items():
        if _is_test_or_doc_path(path):
            continue
        ext = posixpath.splitext(path.lower())[1]
        if ext not in (".ts", ".tsx", ".js", ".jsx"):
            continue
        if not _USE_SERVER_RE.search(text):
            continue
        if _PUBLIC_ACTION_HINT_RE.search(path) and ".delete" not in text and "stripe" not in text.lower() and "/v1/payments/" not in text:
            continue
        if _SERVER_ACTION_MUTATION_RE.search(text):
            saw_mutating = True
            if not _SERVER_ACTION_AUTH_RE.search(text):
                hits.append(path)

    if hits:
        return CheckFinding(
            code="LK-11",
            passed=False,
            status="fail",
            severity="critical",
            title="Next.js Server Action 인증 누락",
            detail=f'"use server" 변경 액션 내 세션·인증 검증 누락: {", ".join(hits[:2])}',
            metric=f"무인증 액션 {len(hits)}건",
            evidence_selector=hits[0],
        )
    if saw_mutating:
        return CheckFinding(
            code="LK-11",
            passed=True,
            status="pass",
            severity="critical",
            title="Next.js Server Action 인증 누락",
            detail='"use server" 변경 서버 액션에 인증·세션 검증이 존재합니다.',
        )
    return CheckFinding(
        code="LK-11",
        passed=True,
        status="na",
        severity="critical",
        title="Next.js Server Action 인증 누락",
        detail='Next.js "use server" 변경 서버 액션이 감지되지 않았습니다.',
    )


_PY_REQ_LINE_RE = re.compile(r"^\s*([A-Za-z0-9._-]+)\s*(?:==|>=|<=|~=|<|>)?\s*([^\s;#]+)?")
_PYPROJECT_DEP_RE = re.compile(r"""['"]([A-Za-z0-9._-]+)\s*([^'"]*)['"]""")


def _extract_raw_dependencies(snapshot: RepoSnapshot) -> tuple[dict[str, str], dict[str, str], Optional[str]]:
    npm_deps: dict[str, str] = {}
    py_deps: dict[str, str] = {}
    first_manifest: Optional[str] = None

    for path, text in snapshot.text_files.items():
        if path.count("/") > 2:
            continue
        base = posixpath.basename(path).lower()
        if base == "package.json":
            try:
                data = json.loads(text)
            except Exception:
                continue
            first_manifest = first_manifest or path
            for sec in ("dependencies", "devDependencies"):
                block = data.get(sec)
                if isinstance(block, dict):
                    for k, v in block.items():
                        if isinstance(v, str):
                            npm_deps.setdefault(k, v)
        elif base.startswith("requirements") and base.endswith(".txt"):
            first_manifest = first_manifest or path
            for line in text.splitlines():
                clean = line.strip()
                if not clean or clean.startswith(("#", "-r", "--")):
                    continue
                m = _PY_REQ_LINE_RE.match(clean)
                if m:
                    py_deps.setdefault(m.group(1).lower(), m.group(2) or "")
        elif base == "pyproject.toml":
            first_manifest = first_manifest or path
            for m in _PYPROJECT_DEP_RE.finditer(text):
                pkg = m.group(1).lower()
                spec = (m.group(2) or "").strip()
                if spec:
                    py_deps.setdefault(pkg, spec)

    return npm_deps, py_deps, first_manifest


def _extract_locked_npm_versions(snapshot: RepoSnapshot, target_pkgs: set[str]) -> dict[str, str]:
    """Read exact installed versions from package-lock.json or pnpm-lock.yaml if present."""
    locked: dict[str, str] = {}
    targets = {p.lower() for p in target_pkgs}
    if not targets:
        return locked

    for path, text in snapshot.text_files.items():
        if path.count("/") > 2:
            continue
        base = posixpath.basename(path).lower()
        if base == "package-lock.json":
            try:
                data = json.loads(text)
            except Exception:
                continue
            pkgs_map = data.get("packages")
            if isinstance(pkgs_map, dict):
                for pkg in targets:
                    entry = pkgs_map.get(f"node_modules/{pkg}")
                    if isinstance(entry, dict) and isinstance(entry.get("version"), str):
                        locked.setdefault(pkg, entry["version"])
            deps_map = data.get("dependencies")
            if isinstance(deps_map, dict):
                for pkg in targets:
                    entry = deps_map.get(pkg)
                    if isinstance(entry, dict) and isinstance(entry.get("version"), str):
                        locked.setdefault(pkg, entry["version"])
        elif base == "pnpm-lock.yaml":
            for pkg in targets:
                if pkg in locked:
                    continue
                m = re.search(rf"(?:['\"]?/?{re.escape(pkg)}@|^\s*{re.escape(pkg)}:\s*\n\s+version:\s*)(\d+\.\d+\.\d+)", text, re.MULTILINE)
                if m:
                    locked[pkg] = m.group(1)
    return locked


def _check_gh06_cve_and_typosquat(snapshot: RepoSnapshot) -> CheckFinding:
    """GH-06: Match extracted repo dependencies against local curated CVE 50 + typosquatting catalog."""
    npm_deps, py_deps, first_manifest = _extract_raw_dependencies(snapshot)
    if not first_manifest and not npm_deps and not py_deps:
        return CheckFinding(
            code="GH-06",
            passed=True,
            status="na",
            severity="warning",
            title="고위험 CVE·오타(Typosquatting) 패키지",
            detail="검사할 package.json 또는 Python 의존성 매니페스트가 없습니다.",
        )

    locked_npm = _extract_locked_npm_versions(snapshot, set(npm_deps.keys()))
    critical_hits, warning_hits, unverified_hits = cve_catalog.match_dependencies_detailed(
        npm_deps, py_deps, locked_npm=locked_npm
    )
    if critical_hits:
        formatted = [f"{h['package']}({h['version']}) [{h['cve_id']}: {h['summary']}]" for h in critical_hits[:3]]
        return CheckFinding(
            code="GH-06",
            passed=False,
            status="fail",
            severity="critical",
            title="고위험 CVE·오타(Typosquatting) 패키지",
            detail="치명 취약/오타 패키지: " + ", ".join(formatted),
            metric=f"치명 CVE/오타 {len(critical_hits)}건",
            evidence_selector=first_manifest,
        )
    if warning_hits:
        formatted = [f"{h['package']}({h['version']}) [{h['cve_id']}: {h['summary']}]" for h in warning_hits[:3]]
        return CheckFinding(
            code="GH-06",
            passed=False,
            status="fail",
            severity="warning",
            title="고위험 CVE·오타(Typosquatting) 패키지",
            detail="고위험 CVE 패키지: " + ", ".join(formatted),
            metric=f"취약 패키지 {len(warning_hits)}건",
            evidence_selector=first_manifest,
        )
    if unverified_hits:
        formatted = [
            f"{h['package']}(^{h['version']} · {h['cve_id']} {h['fixed_ver']} 권장)"
            for h in unverified_hits[:2]
        ]
        return CheckFinding(
            code="GH-06",
            passed=False,
            status="fail",
            axis="hygiene",
            severity="info",
            title="CVE 범위 확인 권장 (lockfile 미확인)",
            detail="범위 지정(^/~) 상 구버전이 포함될 수 있으나 실제 설치 버전은 패치됐을 수 있습니다: " + ", ".join(formatted),
            metric=f"범위 확인 {len(unverified_hits)}건",
            evidence_selector=first_manifest,
        )
    return CheckFinding(
        code="GH-06",
        passed=True,
        status="pass",
        severity="warning",
        title="고위험 CVE·오타(Typosquatting) 패키지",
        detail="로컬 고위험 CVE 50선 및 오타(Typosquatting) 패키지 매칭 결과 안전합니다.",
    )


def run_repo_checks(snapshot: RepoSnapshot) -> list[CheckFinding]:
    """Run deterministic static code & security checks on a GitHub RepoSnapshot (ZERO LLM)."""
    return [
        _check_gh01_secrets(snapshot),
        _check_gh02_bloat(snapshot),
        _check_gh03_packages_and_logs(snapshot),
        _check_gh04_prod_remnants(snapshot),
        _check_gh05_code_risks(snapshot),
        _check_gh06_cve_and_typosquat(snapshot),
        _check_lk07_supabase_rls(snapshot),
        _check_lk08_ai_proxy_and_loops(snapshot),
        _check_lk09_repo_admin_tampering(snapshot),
        _check_lk10_repo_pg_keys(snapshot),
        _check_lk11_server_actions_auth(snapshot),
    ]


_NPM_TECH_MAP: list[tuple[str, str, bool]] = [
    ("next", "Next.js", True),
    ("react", "React", True),
    ("vue", "Vue", True),
    ("svelte", "Svelte", True),
    ("nuxt", "Nuxt", True),
    ("astro", "Astro", True),
    ("typescript", "TypeScript", True),
    ("vite", "Vite", True),
    ("tailwindcss", "Tailwind CSS", True),
    ("@supabase/supabase-js", "Supabase", False),
    ("firebase", "Firebase", False),
    ("stripe", "Stripe", False),
    ("@stripe/stripe-js", "Stripe", False),
    ("prisma", "Prisma", False),
    ("@prisma/client", "Prisma", False),
    ("express", "Express", False),
    ("openai", "OpenAI", False),
    ("@google/genai", "Gemini", False),
]

_PY_TECH_MAP: list[tuple[str, str]] = [
    ("fastapi", "FastAPI"),
    ("catboost", "CatBoost"),
    ("supabase", "Supabase"),
    ("stripe", "Stripe"),
    ("openai", "OpenAI"),
    ("google-genai", "Gemini"),
    ("psycopg2", "PostgreSQL"),
    ("psycopg", "PostgreSQL"),
    ("asyncpg", "PostgreSQL"),
]

_VER_NUM_RE = re.compile(r"(\d+)(?:\.(\d+))?")


def _format_npm_version(spec: str, major_only: bool = False) -> str:
    m = _VER_NUM_RE.search(spec or "")
    if not m:
        return ""
    major, minor = m.group(1), m.group(2)
    if major_only or not minor or minor == "0":
        return major
    return f"{major}.{minor}"


def extract_repo_tech_stack(snapshot: RepoSnapshot) -> list[str]:
    """Extract recognized tech names (+ clean versions) from repo manifests."""
    found: dict[str, str] = {}

    npm_deps: dict[str, str] = {}
    for path, text in snapshot.text_files.items():
        if posixpath.basename(path).lower() == "package.json" and path.count("/") <= 2:
            try:
                data = json.loads(text)
            except Exception:
                continue
            for sec in ("dependencies", "devDependencies"):
                block = data.get(sec)
                if isinstance(block, dict):
                    for k, v in block.items():
                        if isinstance(v, str):
                            npm_deps.setdefault(k, v)

    for pkg, label, want_ver in _NPM_TECH_MAP:
        if pkg in npm_deps:
            ver = _format_npm_version(npm_deps[pkg], major_only=(label != "TypeScript")) if want_ver else ""
            found.setdefault(label, f"{label} {ver}".strip() if ver else label)

    py_blob = "\n".join(
        text.lower()
        for path, text in snapshot.text_files.items()
        if posixpath.basename(path).lower() in ("requirements.txt", "pyproject.toml") and path.count("/") <= 2
    )
    if py_blob:
        for pkg, label in _PY_TECH_MAP:
            if re.search(rf"(?<![a-z0-9_-]){re.escape(pkg)}(?![a-z0-9_-])", py_blob):
                found.setdefault(label, label)

    return list(found.values())


def merge_tech_stacks(web_stack: list[str], repo_stack: list[str]) -> list[str]:
    """Merge live web stack and repo stack, preferring versioned labels."""
    by_base: dict[str, str] = {}

    def _add(item: str) -> None:
        clean = item.strip()
        if not clean:
            return
        # Match multi-word base names like "Tailwind CSS" before version digits
        m = re.match(r"^(.*?)(?:\s+\d+(?:\.\d+)*)?$", clean)
        base = (m.group(1) if m else clean).strip().lower()
        existing = by_base.get(base)
        if not existing or (len(clean) > len(existing) and re.search(r"\d", clean)):
            by_base[base] = clean

    for s in web_stack:
        _add(s)
    for s in repo_stack:
        _add(s)
    return list(by_base.values())

