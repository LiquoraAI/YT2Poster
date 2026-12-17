export type SummaryStyle = "social" | "tech";
export type OutputLanguage = "zh" | "en";
export type PosterTheme = "tech" | "botanical" | "leather" | "satin";

export interface VideoMetadata {
  video_id: string;
  title: string;
  channel_title: string;
  channel_url: string | null;
  thumbnail_url: string;
  published_at: string | null;
  warnings: string[];
}

export interface TranscriptResult {
  video_id: string;
  text: string;
  language_code: string;
  is_generated: boolean;
  character_count: number;
  original_character_count?: number | null;
}

export interface PosterSection {
  title: string;
  content: string;
}

export interface PosterContent {
  headline: string;
  summary: string;
  sections: PosterSection[];
}

export interface SummaryResponse {
  content: PosterContent;
  model: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
  artifact: ArtifactSummary | null;
}

export interface ArtifactSummary {
  id: string;
  created_at: string;
  headline: string;
  thumbnail_url: string;
  video_title: string;
}

export interface ArtifactRecord {
  id: string;
  video: VideoMetadata;
  content: PosterContent;
  model: string;
  style: SummaryStyle;
  language: OutputLanguage;
  theme: PosterTheme;
}

export interface ArtifactPage {
  items: ArtifactSummary[];
  next_cursor: string | null;
  storage: "local" | "tos";
}

export interface HealthResponse {
  status: "ok";
  ai_configured: boolean;
  model: string;
}
