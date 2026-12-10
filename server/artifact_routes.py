from hashlib import sha256
import re
import secrets
from typing import Annotated

from fastapi import APIRouter, Path, Query, Request, Response
from starlette.concurrency import run_in_threadpool

from server.config import get_settings
from server.errors import ServiceError
from server.models import ArtifactPage, ArtifactRecord
from server.services.artifacts import ARTIFACT_ID_PATTERN, MAX_PNG_BYTES, RETENTION

router = APIRouter(prefix="/api/v1/artifacts", tags=["artifacts"])
COOKIE_NAME = "yt2poster_session"
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}")
ArtifactId = Annotated[str, Path(pattern=ARTIFACT_ID_PATTERN)]


def history_owner(request: Request, response: Response | None = None) -> str:
    token = request.cookies.get(COOKIE_NAME, "")
    if not TOKEN_PATTERN.fullmatch(token):
        if response is None:
            raise ServiceError(404, "ARTIFACT_NOT_FOUND", "未找到这张海报或图片。")
        token = secrets.token_urlsafe(32)
    if response is not None:
        response.set_cookie(
            COOKIE_NAME, token, max_age=int(RETENTION.total_seconds()),
            path=get_settings().public_base_path.rstrip("/") or "/",
            httponly=True, secure=request.url.scheme == "https", samesite="strict",
        )
    return sha256(token.encode()).hexdigest()


@router.get("", response_model=ArtifactPage)
async def list_artifacts(
    request: Request, response: Response, cursor: str | None = Query(default=None, pattern=ARTIFACT_ID_PATTERN),
) -> ArtifactPage:
    owner = history_owner(request, response)
    return await run_in_threadpool(request.app.state.artifacts.page, owner, cursor, 12)


@router.get("/{artifact_id}", response_model=ArtifactRecord)
async def get_artifact(request: Request, artifact_id: ArtifactId) -> ArtifactRecord:
    return await run_in_threadpool(request.app.state.artifacts.get, history_owner(request), artifact_id)


@router.put("/{artifact_id}/image", status_code=204)
async def upload_artifact_image(request: Request, artifact_id: ArtifactId) -> Response:
    owner = history_owner(request)
    if request.headers.get("content-type", "").split(";", 1)[0] != "image/png":
        raise ServiceError(415, "INVALID_ARTIFACT_IMAGE", "图片必须是 PNG 格式。")
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > MAX_PNG_BYTES:
            raise ServiceError(413, "ARTIFACT_IMAGE_TOO_LARGE", "PNG 超出 20 MB，无法暂存。")
        content.extend(chunk)
    await run_in_threadpool(request.app.state.artifacts.save_image, owner, artifact_id, bytes(content))
    return Response(status_code=204)


@router.get("/{artifact_id}/image")
async def download_artifact_image(request: Request, artifact_id: ArtifactId) -> Response:
    image = await run_in_threadpool(request.app.state.artifacts.image, history_owner(request), artifact_id)
    return Response(content=image, media_type="image/png", headers={
        "Content-Disposition": f'attachment; filename="YT2Poster-{artifact_id}.png"',
    })
