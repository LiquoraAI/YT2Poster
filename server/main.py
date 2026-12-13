import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from pathlib import Path

import httpx
from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from server.artifact_routes import history_owner, router as artifact_router
from server.config import ROOT_DIR, get_settings
from server.errors import ServiceError
from server.models import HealthResponse, PosterResult, SummaryRequest, TranscriptResult, VideoMetadata
from server.services.ai import available_models, generate_poster
from server.services.artifacts import ArtifactStore
from server.services.transcript_cache import TranscriptCache
from server.services.youtube import get_thumbnail, get_transcript, get_video_metadata

settings = get_settings()
transcript_cache = TranscriptCache(settings.transcript_cache_dir)
logger = logging.getLogger(__name__)
DIST_DIR = ROOT_DIR / "web" / "dist"
VERSION = "2.0.14"


async def prune_local_artifacts(store: ArtifactStore) -> None:
    while True:
        try:
            await asyncio.to_thread(store.sweep_local)
        except OSError:
            logger.warning("Local artifact cleanup did not complete")
        await asyncio.sleep(3600)


@asynccontextmanager
async def lifespan(app: FastAPI):
    store = ArtifactStore(settings)
    app.state.artifacts = store
    timeout = httpx.Timeout(settings.request_timeout_seconds)
    async with httpx.AsyncClient(
        timeout=timeout,
        follow_redirects=False,
        headers={"User-Agent": f"YT2Poster/{VERSION}"},
    ) as client:
        app.state.http = client
        cleanup = asyncio.create_task(prune_local_artifacts(store)) if store.mode == "local" else None
        try:
            yield
        finally:
            if cleanup is not None:
                cleanup.cancel()
                with suppress(asyncio.CancelledError):
                    await cleanup


app = FastAPI(
    title=settings.app_name,
    version=VERSION,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Content-Type"],
)
app.include_router(artifact_router)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    if request.url.path.startswith("/api/v1/artifacts") or request.url.path == "/api/v1/posters":
        response.headers["Cache-Control"] = "private, no-store"
    return response


@app.exception_handler(ServiceError)
async def service_error_handler(_: Request, exc: ServiceError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": exc.code, "message": exc.message}},
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, __: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"error": {"code": "VALIDATION_ERROR", "message": "请求内容不完整或格式不正确。"}},
    )


@app.get("/api/v1/health", response_model=HealthResponse, tags=["system"])
async def health() -> HealthResponse:
    return HealthResponse(
        ai_configured=bool(settings.dashscope_api_key),
        model=settings.dashscope_model,
        available_models=available_models(settings.dashscope_model),
    )


@app.get("/api/v1/videos/metadata", response_model=VideoMetadata, tags=["video"])
async def video_metadata(request: Request, url: str = Query(min_length=5, max_length=2000)) -> VideoMetadata:
    return await get_video_metadata(
        request.app.state.http,
        url,
        settings.youtube_api_key,
        settings.public_base_path,
    )


@app.get("/api/v1/videos/transcript", response_model=TranscriptResult, tags=["video"])
async def video_transcript(url: str = Query(min_length=5, max_length=2000)) -> TranscriptResult:
    return await asyncio.to_thread(get_transcript, url, settings.max_transcript_chars, transcript_cache)


@app.get("/api/v1/videos/{video_id}/thumbnail", tags=["video"])
async def video_thumbnail(request: Request, video_id: str) -> Response:
    content, content_type = await get_thumbnail(request.app.state.http, video_id)
    return Response(
        content=content,
        media_type=content_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.post("/api/v1/posters", response_model=PosterResult, tags=["poster"])
async def create_poster(request: Request, response: Response, payload: SummaryRequest) -> PosterResult:
    result = await generate_poster(request.app.state.http, payload, settings)
    owner = history_owner(request, response)
    try:
        artifact = await asyncio.to_thread(
            request.app.state.artifacts.save, owner, payload, result, settings.public_base_path,
        )
    except ServiceError:
        artifact = None
    return PosterResult(content=result.content, model=result.model, usage=result.usage, artifact=artifact)


if (DIST_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST_DIR / "assets"), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
async def serve_frontend(full_path: str):
    if not DIST_DIR.is_dir():
        return JSONResponse(
            status_code=503,
            content={"error": {"code": "FRONTEND_NOT_BUILT", "message": "前端尚未构建，请先运行 npm run build。"}},
        )
    if full_path.startswith("api/"):
        return JSONResponse(
            status_code=404,
            content={"error": {"code": "NOT_FOUND", "message": "接口不存在。"}},
        )
    candidate = (DIST_DIR / full_path).resolve()
    if candidate.is_relative_to(DIST_DIR) and candidate.is_file():
        return FileResponse(candidate)
    return FileResponse(DIST_DIR / "index.html")
