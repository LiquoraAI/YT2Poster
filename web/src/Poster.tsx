import { forwardRef, type ReactNode } from "react";
import type { PosterContent, PosterTheme, VideoMetadata } from "./types";

interface PosterProps {
  content: PosterContent;
  video: VideoMetadata;
  theme: PosterTheme;
}

function MetaItem({ children }: { children: ReactNode }) {
  return <span className="poster-meta-item">{children}</span>;
}

const beijingDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", dateStyle: "short" });

export const Poster = forwardRef<HTMLElement, PosterProps>(function Poster(
  { content, video, theme },
  ref,
) {
  const publishedAt = video.published_at;
  const timestamp = publishedAt && publishedAt.length > 10 ? new Date(publishedAt) : null;
  const hasTime = timestamp !== null && Number.isFinite(timestamp.valueOf());
  const date = hasTime ? beijingDate.format(timestamp) : publishedAt?.slice(0, 10);
  const sourceUrl = `https://www.youtube.com/watch?v=${video.video_id}`;

  return (
    <article ref={ref} className={`poster poster-theme-${theme}`} aria-label="海报预览">
      <header className="poster-header">
        <div className="poster-brand-mark">Y</div>
        <div className="poster-brand-name">YT2POSTER</div>
        <div className="poster-brand-subtitle">INTELLIGENT NOTES</div>
      </header>

      <div className="poster-image-wrap">
        <img src={video.thumbnail_url} alt={video.title} className="poster-image" />
        <div className="poster-image-label">VIDEO DIGEST</div>
      </div>

      <div className="poster-body">
        <h2 className="poster-headline">{content.headline}</h2>

        <div className="poster-meta">
          <MetaItem>@{video.channel_title}</MetaItem>
          {date && <MetaItem><time dateTime={date}>{date}</time></MetaItem>}
        </div>

        <section className="poster-summary">
          <div className="poster-section-label">01 / 内容摘要</div>
          <p className="poster-summary-text">{content.summary}</p>
        </section>

        <section className="poster-stories">
          <div className="poster-section-label">02 / 故事与话题</div>
          <div className="poster-story-list">
            {content.sections.map((section, index) => (
              <div className="poster-story" key={index}>
                <div className="poster-story-number">{String(index + 1).padStart(2, "0")}</div>
                <h3 className="poster-story-title">{section.title}</h3>
                <p className="poster-story-content">{section.content}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <footer className="poster-footer">
        <div>
          <strong>LIQUORA.AI</strong>
          <span>AI 辅助整理 · 请结合原视频阅读</span>
        </div>
        <div className="poster-source">{sourceUrl}</div>
      </footer>
    </article>
  );
});
