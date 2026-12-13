import type {
  ArtifactPage,
  ArtifactRecord,
  HealthResponse,
  OutputLanguage,
  PosterContent,
  PosterTheme,
  SummaryResponse,
  SummaryStyle,
  TranscriptResult,
  VideoMetadata,
} from "./types";

const API_BASE = `${import.meta.env.BASE_URL}api/v1`;

interface ErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  const payload = (await response.json().catch(() => ({}))) as ErrorPayload & T;
  if (!response.ok) {
    throw new Error(payload.error?.message || `请求失败（${response.status}），请稍后重试。`);
  }
  return payload;
}

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/health");
}

export function getMetadata(url: string): Promise<VideoMetadata> {
  return request<VideoMetadata>(`/videos/metadata?url=${encodeURIComponent(url)}`);
}

export function getTranscript(url: string): Promise<TranscriptResult> {
  return request<TranscriptResult>(`/videos/transcript?url=${encodeURIComponent(url)}`);
}

export function createPoster(
  video: VideoMetadata,
  transcript: string,
  style: SummaryStyle,
  language: OutputLanguage,
  theme: PosterTheme,
  model?: string,
): Promise<SummaryResponse> {
  return request<SummaryResponse>("/posters", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ video, transcript, style, language, theme, model }),
  });
}

let initialHistory: Promise<ArtifactPage> | undefined;

export function getArtifacts(cursor?: string): Promise<ArtifactPage> {
  if (cursor) return request(`/artifacts?cursor=${encodeURIComponent(cursor)}`);
  initialHistory ??= request<ArtifactPage>("/artifacts").finally(() => { initialHistory = undefined; });
  return initialHistory;
}

export function getArtifact(id: string): Promise<ArtifactRecord> {
  return request(`/artifacts/${encodeURIComponent(id)}`);
}

export async function saveArtifactImage(id: string, image: Blob): Promise<void> {
  await request(`/artifacts/${encodeURIComponent(id)}/image`, {
    method: "PUT",
    headers: { "Content-Type": "image/png" },
    body: image,
  });
}

export type { PosterContent };
