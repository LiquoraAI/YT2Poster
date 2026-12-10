import { forwardRef, type ReactNode } from "react";
import type { PosterContent, PosterTheme, VideoMetadata } from "./types";

interface EditableProps {
  value: string;
  onChange: (value: string) => void;
  className: string;
  label: string;
}

function Editable({ value, onChange, className, label }: EditableProps) {
  return (
    <div
      className={className}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={label}
      spellCheck={false}
      onBlur={(event) => onChange(event.currentTarget.innerText.trim())}
    >
      {value}
    </div>
  );
}

interface PosterProps {
  content: PosterContent;
  video: VideoMetadata;
  theme: PosterTheme;
  onChange: (content: PosterContent) => void;
}

function MetaItem({ children }: { children: ReactNode }) {
  return <span className="poster-meta-item">{children}</span>;
}

export const Poster = forwardRef<HTMLElement, PosterProps>(function Poster(
  { content, video, theme, onChange },
  ref,
) {
  const date = video.published_at ? video.published_at.slice(0, 10) : "YOUTUBE ORIGINAL";
  const sourceUrl = `https://www.youtube.com/watch?v=${video.video_id}`;

  return (
    <article ref={ref} className={`poster poster-${theme}`} aria-label="海报预览">
      <header className="poster-header">
        <div className="poster-brand-mark">Y</div>
        <div className="poster-brand-name">YT2POSTER</div>
        <div className="poster-brand-subtitle">INTELLIGENT NOTES</div>
      </header>

      <div className="poster-image-wrap">
        <img src={video.thumbnail_url} alt={video.title} className="poster-image" />
        <div className="poster-image-label">VIDEO DIGEST</div>
      </div>

      <main className="poster-body">
        <div className="poster-kicker">IDEAS WORTH SHARING</div>
        <Editable
          value={content.headline}
          onChange={(headline) => onChange({ ...content, headline })}
          className="poster-headline"
          label="编辑海报标题"
        />

        <div className="poster-meta">
          <MetaItem>@{video.channel_title}</MetaItem>
          <MetaItem>{date}</MetaItem>
        </div>

        <section className="poster-summary">
          <div className="poster-section-label">01 / 内容摘要</div>
          <Editable
            value={content.summary}
            onChange={(summary) => onChange({ ...content, summary })}
            className="poster-summary-text"
            label="编辑内容摘要"
          />
        </section>

        <section className="poster-stories">
          <div className="poster-section-label">02 / 精彩观点</div>
          <div className="poster-story-list">
            {content.sections.map((section, index) => (
              <div className="poster-story" key={index}>
                <div className="poster-story-number">{String(index + 1).padStart(2, "0")}</div>
                <div className="poster-story-copy">
                  <Editable
                    value={section.title}
                    onChange={(title) => {
                      const sections = content.sections.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, title } : item,
                      );
                      onChange({ ...content, sections });
                    }}
                    className="poster-story-title"
                    label={`编辑第 ${index + 1} 段标题`}
                  />
                  <Editable
                    value={section.content}
                    onChange={(value) => {
                      const sections = content.sections.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, content: value } : item,
                      );
                      onChange({ ...content, sections });
                    }}
                    className="poster-story-content"
                    label={`编辑第 ${index + 1} 段正文`}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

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
