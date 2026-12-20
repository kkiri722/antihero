from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from backend.models import SummonRequest
from backend.soul_parser import summon_repo_soul

app = FastAPI(title="Anti-Hero Game API", version="3.0.0")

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


@app.api_route("/health", methods=["GET", "HEAD"])
async def health():
    return {"ok": True, "version": "3.0.0"}


@app.post("/api/soul/summon")
async def api_summon_soul(req: SummonRequest):
    try:
        profile = await summon_repo_soul(req.github_url)
        return profile.model_dump()
    except ValueError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=400)
    except LookupError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=404)
    except RuntimeError as exc:
        return JSONResponse({"detail": str(exc)}, status_code=429)


_DIST_DIR = Path(__file__).resolve().parents[1] / "frontend" / "dist"

if _DIST_DIR.is_dir():
    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        candidate = (_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(_DIST_DIR.resolve()):
            return FileResponse(candidate)
        index_file = _DIST_DIR / "index.html"
        if index_file.is_file():
            return FileResponse(index_file)
        return {"ok": True, "version": "3.0.0"}
