from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, HttpUrl


SummaryStyle = Literal["social", "tech"]
OutputLanguage = Literal["zh", "en"]
PosterTheme = Literal["tech", "botanical", "leather", "satin"]


class VideoMetadata(BaseModel):
    video_id: str = Field(pattern=r"^[A-Za-z0-9_-]{11}$")
    title: str = Field(min_length=1, max_length=500)
    channel_title: str = Field(min_length=1, max_length=300)
    channel_url: HttpUrl | None = None
    thumbnail_url: str
    published_at: str | None = None
    warnings: list[str] = Field(default_factory=list)


class TranscriptResult(BaseModel):
    video_id: str
    text: str = Field(min_length=1)
    language_code: str
    is_generated: bool
    character_count: int
    original_character_count: int | None = None


class PosterSection(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    content: str = Field(min_length=1, max_length=4000)


class PosterContent(BaseModel):
    headline: str = Field(min_length=1, max_length=240)
    summary: str = Field(min_length=1, max_length=5000)
    sections: list[PosterSection] = Field(min_length=1)


class SummaryRequest(BaseModel):
    video: VideoMetadata
    transcript: str = Field(min_length=1)
    style: SummaryStyle = "social"
    language: OutputLanguage = "zh"
    theme: PosterTheme = "tech"
    model: str | None = Field(default=None, min_length=1, max_length=100)


class UsageStats(BaseModel):
    input_tokens: int = 0
    output_tokens: int = 0


class SummaryResponse(BaseModel):
    content: PosterContent
    model: str
    usage: UsageStats


class ArtifactRecord(BaseModel):
    id: str
    created_at: datetime
    video: VideoMetadata
    content: PosterContent
    model: str
    style: SummaryStyle
    language: OutputLanguage
    theme: PosterTheme


class ArtifactSummary(BaseModel):
    id: str
    created_at: datetime
    headline: str
    thumbnail_url: str
    video_title: str


class ArtifactPage(BaseModel):
    items: list[ArtifactSummary]
    next_cursor: str | None = None
    storage: Literal["local", "tos"]


class PosterResult(SummaryResponse):
    artifact: ArtifactSummary | None = None


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    ai_configured: bool
    model: str
    available_models: list[str]
