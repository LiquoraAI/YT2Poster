from datetime import datetime, timedelta, timezone
import logging
from math import ceil
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from uuid import uuid4

from tos import ACLType, TosClientV2
from tos.exceptions import TosClientError, TosServerError

from server.config import Settings
from server.errors import ServiceError
from server.models import ArtifactPage, ArtifactRecord, ArtifactSummary, SummaryRequest, SummaryResponse

logger = logging.getLogger(__name__)
ARTIFACT_ID_PATTERN = r"^[0-9]{13}-[0-9a-f]{32}$"
MAX_PNG_BYTES = 20 * 1024 * 1024
RETENTION_DAYS = 7
RETENTION = timedelta(days=RETENTION_DAYS)
TIMESTAMP_BASE = 9_999_999_999_999


class LocalObjects:
    def __init__(self, root: Path):
        self.root = root

    def put(self, key: str, content: bytes, content_type: str, expires: int) -> None:
        path = self.root / key
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
            try:
                temporary.write(content)
                temporary.flush()
                os.fsync(temporary.fileno())
                os.replace(temporary.name, path)
            finally:
                Path(temporary.name).unlink(missing_ok=True)

    def get(self, key: str) -> bytes:
        return (self.root / key).read_bytes()

    def keys(self, prefix: str, marker: str, limit: int) -> list[str]:
        files = sorted((self.root / prefix).glob("*.json"))
        return [key for path in files if (key := f"{prefix}{path.name}") > marker][:limit]

    def sweep(self, prefix: str) -> None:
        now = datetime.now(timezone.utc)
        for kind, extension in (("records", "json"), ("images", "png")):
            for path in (self.root / prefix).glob(f"*/{kind}/*.{extension}"):
                if re.fullmatch(ARTIFACT_ID_PATTERN, path.stem) and expired(path.stem, now):
                    path.unlink(missing_ok=True)


class TosObjects:
    def __init__(self, settings: Settings):
        required = (settings.tos_access_key_id, settings.tos_secret_access_key, settings.tos_endpoint,
                    settings.tos_region, settings.tos_bucket)
        if not all(value.strip() for value in required):
            raise ValueError("TOS artifact storage configuration is incomplete")
        self.bucket = settings.tos_bucket
        self.client = TosClientV2(
            settings.tos_access_key_id, settings.tos_secret_access_key, settings.tos_endpoint,
            settings.tos_region, max_retry_count=1, request_timeout=15, connection_time=5,
        )

    def put(self, key: str, content: bytes, content_type: str, expires: int) -> None:
        self.client.put_object(self.bucket, key, content=content, content_type=content_type,
                               acl=ACLType.ACL_Private, cache_control="private, no-store", object_expires=expires)

    def get(self, key: str) -> bytes:
        try:
            return self.client.get_object(self.bucket, key).read()
        except TosServerError as exc:
            if exc.status_code == 404:
                raise FileNotFoundError from exc
            raise

    def keys(self, prefix: str, marker: str, limit: int) -> list[str]:
        result = self.client.list_objects(self.bucket, prefix=prefix, marker=marker or None, max_keys=limit)
        return [item.key for item in (result.contents or [])]


def storage_error(exc: Exception) -> ServiceError:
    logger.warning("Artifact storage request failed: %s (%s)", type(exc).__name__, getattr(exc, "status_code", ""))
    return ServiceError(503, "ARTIFACT_STORAGE_UNAVAILABLE", "海报存储暂时不可用，请稍后重试。")


class ArtifactStore:
    def __init__(self, settings: Settings):
        self.mode = settings.artifact_storage
        self.prefix = settings.tos_artifact_prefix.strip("/")
        if not re.fullmatch(r"[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*", self.prefix):
            raise ValueError("Invalid artifact storage prefix")
        self.objects = TosObjects(settings) if self.mode == "tos" else LocalObjects(settings.artifact_local_dir)

    def sweep_local(self) -> None:
        if isinstance(self.objects, LocalObjects):
            self.objects.sweep(self.prefix)

    def _read(self, key: str) -> bytes:
        try:
            return self.objects.get(key)
        except FileNotFoundError as exc:
            raise ServiceError(404, "ARTIFACT_NOT_FOUND", "未找到这张海报或图片。") from exc
        except (OSError, TosClientError, TosServerError) as exc:
            raise storage_error(exc) from exc

    def _write(self, key: str, content: bytes, content_type: str, expires: int = RETENTION_DAYS) -> None:
        try:
            self.objects.put(key, content, content_type, expires)
        except (OSError, TosClientError, TosServerError) as exc:
            raise storage_error(exc) from exc

    def save(self, owner: str, request: SummaryRequest, result: SummaryResponse, base_path: str) -> ArtifactSummary:
        now = datetime.now(timezone.utc)
        artifact_id = f"{TIMESTAMP_BASE - int(now.timestamp() * 1000):013d}-{uuid4().hex}"
        thumbnail = f"{base_path.rstrip('/')}/api/v1/videos/{request.video.video_id}/thumbnail"
        record = ArtifactRecord(
            id=artifact_id, created_at=now, model=result.model, content=result.content,
            video=request.video.model_copy(update={"thumbnail_url": thumbnail}),
            style=request.style, language=request.language, theme=request.theme,
        )
        key = f"{self.prefix}/{owner}/records/{artifact_id}.json"
        self._write(key, record.model_dump_json().encode(), "application/json")
        return summarize(record)

    def get(self, owner: str, artifact_id: str) -> ArtifactRecord:
        require_fresh(artifact_id)
        data = self._read(f"{self.prefix}/{owner}/records/{artifact_id}.json")
        try:
            return ArtifactRecord.model_validate_json(data)
        except ValueError as exc:
            raise storage_error(exc) from exc

    def page(self, owner: str, cursor: str | None, limit: int) -> ArtifactPage:
        prefix = f"{self.prefix}/{owner}/records/"
        marker = f"{prefix}{cursor}.json" if cursor else ""
        try:
            keys = self.objects.keys(prefix, marker, limit + 1)
        except (OSError, TosClientError, TosServerError) as exc:
            raise storage_error(exc) from exc
        ids = [key.removeprefix(prefix).removesuffix(".json") for key in keys]
        now = datetime.now(timezone.utc)
        ids = [artifact_id for artifact_id in ids
               if re.fullmatch(ARTIFACT_ID_PATTERN, artifact_id) and not expired(artifact_id, now)]
        items = [summarize(self.get(owner, artifact_id)) for artifact_id in ids[:limit]]
        return ArtifactPage(items=items, next_cursor=ids[limit - 1] if len(ids) > limit else None, storage=self.mode)

    def save_image(self, owner: str, artifact_id: str, content: bytes) -> None:
        record = self.get(owner, artifact_id)
        if (not content.startswith(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR")
                or not content.endswith(b"\x00\x00\x00\x00IEND\xaeB`\x82")):
            raise ServiceError(422, "INVALID_ARTIFACT_IMAGE", "请选择有效的 PNG 海报。")
        remaining = (record.created_at + RETENTION - datetime.now(timezone.utc)).total_seconds()
        self._write(f"{self.prefix}/{owner}/images/{artifact_id}.png", content, "image/png",
                    expires=max(1, ceil(remaining / 86_400)))

    def image(self, owner: str, artifact_id: str) -> bytes:
        require_fresh(artifact_id)
        return self._read(f"{self.prefix}/{owner}/images/{artifact_id}.png")


def summarize(record: ArtifactRecord) -> ArtifactSummary:
    return ArtifactSummary(
        id=record.id, created_at=record.created_at, headline=record.content.headline,
        thumbnail_url=record.video.thumbnail_url, video_title=record.video.title,
    )


def expired(artifact_id: str, now: datetime) -> bool:
    created_ms = TIMESTAMP_BASE - int(artifact_id.split("-", 1)[0])
    return created_ms <= int((now - RETENTION).timestamp() * 1000)


def require_fresh(artifact_id: str) -> None:
    if expired(artifact_id, datetime.now(timezone.utc)):
        raise ServiceError(404, "ARTIFACT_EXPIRED", "海报已超过 7 天保留期限。")
