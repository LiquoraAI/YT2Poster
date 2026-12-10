import logging
import re
from urllib.parse import parse_qs, urlparse

import httpx
from youtube_transcript_api import NoTranscriptFound, TranscriptsDisabled, YouTubeTranscriptApi

from server.errors import ServiceError
from server.models import TranscriptResult, VideoMetadata

logger = logging.getLogger(__name__)
VIDEO_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{11}$")
LANGUAGE_PREFERENCES = ("zh-CN", "zh-Hans", "zh", "en-US", "en")


def extract_video_id(value: str) -> str:
    raw = value.strip()
    if not raw:
        raise ServiceError(422, "INVALID_YOUTUBE_URL", "请输入 YouTube 视频链接。")
    parsed = urlparse(raw if "://" in raw else f"https://{raw}")
    host = (parsed.hostname or "").lower().removeprefix("www.")
    path_parts = [part for part in parsed.path.split("/") if part]
    video_id = ""

    if host == "youtu.be" and path_parts:
        video_id = path_parts[0]
    elif host == "youtube.com" or host.endswith(".youtube.com") or host == "youtube-nocookie.com":
        if parsed.path == "/watch":
            video_id = parse_qs(parsed.query).get("v", [""])[0]
        elif len(path_parts) >= 2 and path_parts[0] in {"shorts", "embed", "live"}:
            video_id = path_parts[1]

    if not VIDEO_ID_PATTERN.fullmatch(video_id):
        raise ServiceError(
            422,
            "INVALID_YOUTUBE_URL",
            "链接格式不受支持，请输入 watch、youtu.be、Shorts 或 Live 视频链接。",
        )
    return video_id


async def get_video_metadata(
    client: httpx.AsyncClient,
    video_url: str,
    youtube_api_key: str,
    public_base_path: str,
) -> VideoMetadata:
    video_id = extract_video_id(video_url)
    try:
        response = await client.get(
            "https://www.youtube.com/oembed",
            params={
                "url": f"https://www.youtube.com/watch?v={video_id}",
                "format": "json",
            },
        )
        response.raise_for_status()
        data = response.json()
        title = str(data["title"]).strip()
        channel_title = str(data["author_name"]).strip()
        channel_url = data.get("author_url")
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
        logger.info("YouTube metadata request failed: %s", type(exc).__name__)
        raise ServiceError(
            502,
            "METADATA_UNAVAILABLE",
            "暂时无法读取视频信息，请确认视频公开可访问后重试。",
        ) from exc

    published_at = None
    warnings: list[str] = []
    if youtube_api_key:
        try:
            date_response = await client.get(
                "https://www.googleapis.com/youtube/v3/videos",
                params={"part": "snippet", "id": video_id, "key": youtube_api_key},
            )
            date_response.raise_for_status()
            items = date_response.json().get("items", [])
            if items:
                published_at = items[0]["snippet"]["publishedAt"]
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
            logger.info("YouTube publish date request failed: %s", type(exc).__name__)
            warnings.append("发布时间暂时不可用，其他内容不受影响。")

    base_path = public_base_path.rstrip("/")
    return VideoMetadata(
        video_id=video_id,
        title=title,
        channel_title=channel_title,
        channel_url=channel_url,
        thumbnail_url=f"{base_path}/api/v1/videos/{video_id}/thumbnail",
        published_at=published_at,
        warnings=warnings,
    )


def get_transcript(video_url: str, max_characters: int) -> TranscriptResult:
    video_id = extract_video_id(video_url)
    try:
        transcript_list = YouTubeTranscriptApi().list(video_id)
        transcripts = list(transcript_list)
        if not transcripts:
            raise ServiceError(404, "TRANSCRIPT_UNAVAILABLE", "未找到可用字幕，请手动粘贴视频转录文本。")

        def rank(transcript: object) -> tuple[int, int]:
            language_code = getattr(transcript, "language_code", "")
            try:
                language_rank = LANGUAGE_PREFERENCES.index(language_code)
            except ValueError:
                language_rank = len(LANGUAGE_PREFERENCES)
            return (1 if getattr(transcript, "is_generated", True) else 0, language_rank)

        selected = sorted(transcripts, key=rank)[0]
        snippets = selected.fetch()
        text = re.sub(r"\s+", " ", " ".join(item.text for item in snippets)).strip()
        if not text:
            raise ServiceError(404, "EMPTY_TRANSCRIPT", "视频字幕为空，请改为手动粘贴文本。")
        if len(text) > max_characters:
            raise ServiceError(
                413,
                "TRANSCRIPT_TOO_LONG",
                f"字幕超过 {max_characters:,} 字符，请分段整理后再生成海报。",
            )
        return TranscriptResult(
            video_id=video_id,
            text=text,
            language_code=selected.language_code,
            is_generated=selected.is_generated,
            character_count=len(text),
        )
    except ServiceError:
        raise
    except (TranscriptsDisabled, NoTranscriptFound) as exc:
        raise ServiceError(
            404,
            "TRANSCRIPT_UNAVAILABLE",
            "未找到可用字幕。你仍可手动粘贴视频转录文本继续生成。",
        ) from exc
    except Exception as exc:
        error_name = type(exc).__name__
        logger.info("YouTube transcript request failed: %s", error_name)
        if error_name in {"RequestBlocked", "IpBlocked"}:
            message = "YouTube 暂时限制了当前服务器的字幕请求，请稍后重试或手动粘贴字幕。"
            code = "TRANSCRIPT_REQUEST_BLOCKED"
        elif error_name in {"VideoUnavailable", "VideoUnplayable"}:
            message = "视频不可用或受到访问限制，请检查链接。"
            code = "VIDEO_UNAVAILABLE"
        else:
            message = "字幕获取失败，请稍后重试或手动粘贴字幕。"
            code = "TRANSCRIPT_UNAVAILABLE"
        raise ServiceError(502, code, message) from exc


async def get_thumbnail(client: httpx.AsyncClient, video_id: str) -> tuple[bytes, str]:
    if not VIDEO_ID_PATTERN.fullmatch(video_id):
        raise ServiceError(404, "THUMBNAIL_NOT_FOUND", "封面不存在。")
    last_error: Exception | None = None
    for quality in ("maxresdefault", "hqdefault"):
        try:
            response = await client.get(f"https://i.ytimg.com/vi/{video_id}/{quality}.jpg")
            response.raise_for_status()
            content_type = response.headers.get("content-type", "image/jpeg").split(";")[0]
            if not content_type.startswith("image/"):
                raise httpx.HTTPError("Unexpected thumbnail content type")
            return response.content, content_type
        except httpx.HTTPError as exc:
            last_error = exc
    raise ServiceError(404, "THUMBNAIL_NOT_FOUND", "暂时无法获取视频封面。") from last_error
