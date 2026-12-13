import { useEffect, useRef, useState } from "react";
import { toBlob } from "html-to-image";
import liquoraLogo from "../liquora-logo.png";
import "./go-nav.css";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Link2,
  Loader2,
  Palette,
  Sparkles,
  Youtube,
  Zap,
} from "lucide-react";
import { createPoster, getArtifact, getHealth, getMetadata, getTranscript, saveArtifactImage } from "./api";
import { Poster } from "./Poster";
import { ModelPicker } from "./ModelPicker";
import { PosterHistory } from "./PosterHistory";
import type {
  ArtifactSummary,
  HealthResponse,
  OutputLanguage,
  PosterContent,
  PosterTheme,
  SummaryStyle,
  VideoMetadata,
} from "./types";

type Phase = "idle" | "metadata" | "transcript" | "analyzing";

const phaseCopy: Record<Exclude<Phase, "idle">, string> = {
  metadata: "正在读取视频信息…",
  transcript: "正在获取与整理字幕…",
  analyzing: "AI 正在提炼观点与设计内容…",
};


const themes: { id: PosterTheme; name: string }[] = [
  { id: "tech", name: "科技蓝" },
  { id: "botanical", name: "草本绿" },
  { id: "leather", name: "皮革棕" },
  { id: "satin", name: "云缎灰" },
];

const themePreferenceKey = "yt2poster:preferred-theme";
const modelPreferenceKey = "yt2poster:preferred-model";

function readPreference(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function savePreference(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Keep the selection for this session when browser storage is unavailable.
  }
}

function readPreferredTheme(): PosterTheme {
  const saved = readPreference(themePreferenceKey);
  return themes.find(({ id }) => id === saved)?.id ?? "tech";
}

interface CurrentPoster {
  content: PosterContent;
  video: VideoMetadata;
  model: string;
  archive?: { id: string; theme: PosterTheme };
}

async function renderPosterImage(poster: HTMLElement): Promise<Blob> {
  const canvas = document.createElement("div");
  canvas.className = "poster-export";
  canvas.setAttribute("aria-hidden", "true");
  const imageElement = poster.cloneNode(true) as HTMLElement;
  canvas.append(imageElement);
  document.body.append(canvas);
  try {
    await document.fonts.ready;
    const image = await toBlob(imageElement, {
      pixelRatio: 2,
      cacheBust: true,
      backgroundColor: getComputedStyle(imageElement).backgroundColor,
    });
    if (!image) throw new Error("PNG encoding failed");
    return image;
  } finally {
    canvas.remove();
  }
}

function App() {
  const [url, setUrl] = useState("");
  const [style, setStyle] = useState<SummaryStyle>("social");
  const [language, setLanguage] = useState<OutputLanguage>("zh");
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [currentPoster, setCurrentPoster] = useState<CurrentPoster | null>(null);
  const [latestArtifact, setLatestArtifact] = useState<ArtifactSummary | null>(null);
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [preferredTheme, setPreferredTheme] = useState(readPreferredTheme);
  const [theme, setTheme] = useState(preferredTheme);
  const [phase, setPhase] = useState<Phase>("idle");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [preferredModel, setPreferredModel] = useState(() => readPreference(modelPreferenceKey));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState("");
  const posterRef = useRef<HTMLElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const content = currentPoster?.content;
  const archive = currentPoster?.archive;
  const busy = phase !== "idle";
  const models = health?.available_models ?? (health ? [health.model] : []);
  const selectedModel = preferredModel && models.includes(preferredModel) ? preferredModel : undefined;
  const isCurrentVideo = currentPoster && metadata?.video_id === currentPoster.video.video_id;

  useEffect(() => {
    getHealth().then(setHealth).catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    const poster = posterRef.current;
    if (!pendingImage || !poster) return;
    renderPosterImage(poster).then((image) => saveArtifactImage(pendingImage, image)).then(() => {
      setArchiveError((previous) => previous === pendingImage ? null : previous);
    }).catch(() => setArchiveError(pendingImage)).finally(() => {
      setPendingImage((previous) => previous === pendingImage ? null : previous);
    });
  }, [pendingImage]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function updateUrl(nextUrl: string) {
    setUrl(nextUrl);
    setMetadata(null);
    setError("");
    setNotice("");
  }

  function chooseTheme(nextTheme: PosterTheme) {
    setTheme(nextTheme);
    setPreferredTheme(nextTheme);
    savePreference(themePreferenceKey, nextTheme);
  }

  function chooseModel(model: string) {
    setPreferredModel(model);
    savePreference(modelPreferenceKey, model);
  }

  async function handleGenerate() {
    if (!url.trim()) {
      setError("请先粘贴一个 YouTube 视频链接。");
      return;
    }
    setError("");
    setNotice("");
    setPhase("metadata");

    try {
      const video = await getMetadata(url.trim());
      setMetadata(video);
      if (video.warnings.length) setNotice(video.warnings.join(" "));

      setPhase("transcript");
      const { text } = await getTranscript(url.trim());

      setPhase("analyzing");
      const result = await createPoster(video, text, style, language, preferredTheme, selectedModel);
      const saved = result.artifact;
      setCurrentPoster({ video, content: result.content, model: result.model,
        archive: saved ? { id: saved.id, theme: preferredTheme } : undefined });
      setTheme(preferredTheme);
      if (saved) {
        setLatestArtifact(saved);
        setPendingImage(saved.id);
      }
      setNotice(saved ? "海报已生成。" : "海报已生成。暂存服务不可用，可以先导出 PNG。");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "生成失败，请稍后重试。");
    } finally {
      setPhase("idle");
    }
  }

  async function exportPoster() {
    const poster = posterRef.current;
    if (!poster || !content) return;
    setExporting(true);
    try {
      const image = await renderPosterImage(poster);
      const imageUrl = URL.createObjectURL(image);
      const link = document.createElement("a");
      const filename = content.headline.replace(/[\\/:*?"<>|]/g, "").slice(0, 60) || "YT2Poster";
      link.download = `${filename}.png`;
      link.href = imageUrl;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(imageUrl), 1000);
      setToast("PNG 海报已导出");
    } catch {
      setError("图片导出失败，请确认封面已加载完成后重试。");
    } finally {
      setExporting(false);
    }
  }

  async function openArtifact(id: string) {
    setOpening(true);
    setHistoryError("");
    try {
      const record = await getArtifact(id);
      setCurrentPoster({ video: record.video, content: record.content, model: record.model,
        archive: { id: record.id, theme: record.theme } });
      setMetadata(record.video);
      setUrl(`https://www.youtube.com/watch?v=${record.video.video_id}`);
      setStyle(record.style);
      setLanguage(record.language);
      setTheme(record.theme);
      setError("");
      setNotice("");
      previewRef.current?.scrollIntoView({ block: "start" });
    } catch (caught) {
      setHistoryError(caught instanceof Error ? caught.message : "历史海报暂时无法打开。");
    } finally {
      setOpening(false);
    }
  }

  async function copyPoster() {
    if (!currentPoster) return;
    const { content, video } = currentPoster;
    const text = [
      content.headline,
      "",
      content.summary,
      "",
      ...content.sections.flatMap((section, index) => [
        `${index + 1}. ${section.title}`,
        section.content,
        "",
      ]),
      `原视频：https://www.youtube.com/watch?v=${video.video_id}`,
    ].join("\n");
    await navigator.clipboard.writeText(text);
    setToast("海报文案已复制");
  }

  const progressIndex = phase === "metadata" ? 0 : phase === "transcript" ? 1 : 2;

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="site-brand" href="https://go.liquora.ai/" aria-label="Liquora 首页">
          <img src={liquoraLogo} alt="Liquora AI" width={96} height={26} />
        </a>
        <nav className="go-app-nav" aria-label="应用导航">
          <a href="https://go.liquora.ai/">投资大师</a>
          <a href={import.meta.env.BASE_URL} aria-current="page">YouTube 笔记</a>
          <a href="https://go.liquora.ai/tp/">TP Financial</a>
        </nav>
        <div className="header-product">YT2POSTER <span>2.0.15</span></div>
        <div className={`ai-status ${health?.ai_configured ? "online" : ""}`}>
          <span className="status-dot" />
          {health === null ? "正在连接服务" : health.ai_configured ? "AI 已连接" : "AI 等待配置"}
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="eyebrow"><Sparkles size={14} /> AI-POWERED STORYTELLING</div>
          <h1>把值得看的视频，<br /><em>变成值得分享的海报。</em></h1>
          <p>从 YouTube 字幕到结构化内容，一次生成、高清导出。</p>
        </section>

        <div className="workspace">
          <section className="control-panel" aria-label="海报生成设置">
            <div className="panel-heading">
              <span className="panel-number">01</span>
              <div><h2>创建你的海报</h2><p>一个链接，剩下的交给 AI。</p></div>
            </div>

            <label className="field-label" htmlFor="youtube-url">YouTube 视频链接</label>
            <div className="url-input-wrap">
              <Link2 size={18} />
              <input
                id="youtube-url"
                type="url"
                value={url}
                onClick={() => {
                  if (url) updateUrl("");
                }}
                onChange={(event) => updateUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !busy) void handleGenerate();
                }}
                placeholder="https://www.youtube.com/watch?v=…"
                disabled={busy || opening}
              />
              {url && <Check size={17} className="input-check" />}
            </div>

            <div className="option-group">
              <div className="option-heading">
                <span className="field-label">内容风格</span>
                <div className="language-control" role="group" aria-label="输出语言">
                  <button type="button" aria-pressed={language === "zh"} disabled={busy || opening}
                    onClick={() => setLanguage("zh")}>中文</button>
                  <button type="button" aria-pressed={language === "en"} disabled={busy || opening}
                    onClick={() => setLanguage("en")}>EN</button>
                </div>
              </div>
              <div className="segmented-control">
                <button className={style === "social" ? "active" : ""} onClick={() => setStyle("social")} disabled={busy}>
                  <Sparkles size={15} /> 社媒故事
                </button>
                <button className={style === "tech" ? "active" : ""} onClick={() => setStyle("tech")} disabled={busy}>
                  <Zap size={15} /> 技术笔记
                </button>
              </div>
            </div>

            {health && (
              <ModelPicker
                models={models}
                value={selectedModel ?? health.model}
                onChange={chooseModel}
                disabled={busy || opening || !health.ai_configured}
              />
            )}

            {metadata && (
              <div className="video-card">
                <img src={metadata.thumbnail_url} alt="视频封面" />
                <div><strong>{metadata.title}</strong><span><Youtube size={13} /> {metadata.channel_title}</span></div>
              </div>
            )}

            {health?.ai_configured === false && (
              <div className="message warning"><AlertCircle size={17} /><span>请在服务端配置 <code>DASHSCOPE_API_KEY</code> 后重启服务。</span></div>
            )}
            {error && <div className="message error" role="alert"><AlertCircle size={17} /><span>{error}</span></div>}
            {notice && !error && <div className="message success"><Check size={17} /><span>{notice}</span></div>}

            <button
              className="generate-button"
              onClick={() => void handleGenerate()}
              disabled={busy || opening || health?.ai_configured === false}
            >
              {busy ? <Loader2 className="spin" size={19} /> : <Sparkles size={19} />}
              {busy ? phaseCopy[phase] : isCurrentVideo ? "重新生成海报" : "生成我的海报"}
              {!busy && <ArrowUpRight size={18} />}
            </button>

            {busy && (
              <div className="progress-steps" aria-live="polite">
                {["读取视频", "整理字幕", "生成内容"].map((label, index) => (
                  <div className={index < progressIndex ? "done" : index === progressIndex ? "active" : ""} key={label}>
                    <span>{index < progressIndex ? <Check size={12} /> : index + 1}</span>{label}
                  </div>
                ))}
              </div>
            )}
            <p className="privacy-note">字幕将发送至阿里云百炼生成内容，请仅处理你有权使用的视频。</p>
          </section>

          <section ref={previewRef} className="preview-panel" aria-label="海报工作区">
            <div className="preview-toolbar">
              <div className="preview-title"><ImageIcon size={17} /><span>海报预览</span></div>
              {busy && <span className="preview-progress" role="status">{phaseCopy[phase]}</span>}
              {!busy && content && (
                <div className="preview-actions">
                  <button onClick={() => void copyPoster()} title="复制文案"><Copy size={16} /><span>复制</span></button>
                  <button className="export-button" onClick={() => void exportPoster()} disabled={exporting} aria-label={exporting ? "导出中" : "导出 PNG"}>
                    {exporting ? <Loader2 className="spin" size={16} /> : <Download size={16} />}
                    <span>{exporting ? "导出中" : "导出 PNG"}</span>
                  </button>
                </div>
              )}
            </div>

            {busy ? (
              <div className="poster-canvas poster-loading" aria-hidden="true">
                <div className="poster-skeleton">
                  <div className="poster-skeleton-header"><i /><i /></div>
                  <div className="poster-skeleton-cover" />
                  <div className="poster-skeleton-body">
                    <div className="poster-skeleton-title" />
                    <div className="poster-skeleton-meta" />
                    <div className="poster-skeleton-summary"><i /><i /><i /></div>
                  </div>
                </div>
              </div>
            ) : currentPoster ? (
              <>
                <div className="theme-bar">
                  <span><Palette size={15} /> 海报主题</span>
                  <div>
                    {themes.map((item) => (
                      <button key={item.id} aria-pressed={theme === item.id} disabled={busy || opening}
                        onClick={() => chooseTheme(item.id)}>
                        <i className={`theme-swatch poster-theme-${item.id}`} />{item.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="poster-canvas"><Poster ref={posterRef} content={currentPoster.content} video={currentPoster.video} theme={theme} /></div>
                <div className="generation-note">Generated by {currentPoster.model}</div>
                {archive && archiveError === archive.id && (
                  <div className="archive-warning" role="status">
                    文案已暂存，PNG 暂存失败。
                    <button type="button" disabled={pendingImage === archive.id} onClick={() => {
                      setTheme(archive.theme);
                      setPendingImage(archive.id);
                    }}>重试暂存</button>
                  </div>
                )}
              </>
            ) : (
              <div className="empty-preview">
                <div className="empty-poster">
                  <div className="empty-poster-top"><span>Y</span><i /></div>
                  <div className="empty-image"><Youtube size={34} /></div>
                  <div className="empty-lines"><i /><i /><i /><i /></div>
                  <Sparkles className="empty-spark" size={28} />
                </div>
                <h3>你的故事，将在这里成形</h3>
                <p>粘贴视频链接并点击生成<br />AI 会生成摘要并逐段重述故事与话题</p>
              </div>
            )}
          </section>
        </div>
        <PosterHistory latest={latestArtifact} selectedId={archive?.id} disabled={busy || opening}
          onOpen={(id) => void openArtifact(id)} />
        {historyError && <p className="history-error" role="alert">{historyError}</p>}
      </main>

      <footer className="site-footer"><span>YT2Poster by Liquora AI</span><span>从长内容，到好内容。</span></footer>
      {toast && <div className="toast"><Check size={16} />{toast}</div>}
    </div>
  );
}

export default App;
