import { useEffect, useRef, useState } from "react";
import { toPng } from "html-to-image";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Palette,
  Sparkles,
  Youtube,
  Zap,
} from "lucide-react";
import { createPoster, getHealth, getMetadata, getTranscript } from "./api";
import { Poster } from "./Poster";
import type {
  HealthResponse,
  OutputLanguage,
  PosterContent,
  PosterTheme,
  SummaryStyle,
  VideoMetadata,
} from "./types";

type Phase = "idle" | "metadata" | "transcript" | "analyzing";
type SourceMode = "auto" | "manual";

const phaseCopy: Record<Exclude<Phase, "idle">, string> = {
  metadata: "正在读取视频信息…",
  transcript: "正在获取与整理字幕…",
  analyzing: "AI 正在提炼观点与设计内容…",
};

const themes: { id: PosterTheme; name: string }[] = [
  { id: "editorial", name: "杂志" },
  { id: "paper", name: "暖纸" },
  { id: "midnight", name: "暗夜" },
];

function App() {
  const [url, setUrl] = useState("");
  const [style, setStyle] = useState<SummaryStyle>("social");
  const [language, setLanguage] = useState<OutputLanguage>("zh");
  const [sourceMode, setSourceMode] = useState<SourceMode>("auto");
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [transcriptInfo, setTranscriptInfo] = useState("");
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [content, setContent] = useState<PosterContent | null>(null);
  const [model, setModel] = useState("");
  const [theme, setTheme] = useState<PosterTheme>("editorial");
  const [phase, setPhase] = useState<Phase>("idle");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState("");
  const posterRef = useRef<HTMLElement>(null);
  const busy = phase !== "idle";

  useEffect(() => {
    getHealth().then(setHealth).catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function handleGenerate() {
    if (!url.trim()) {
      setError("请先粘贴一个 YouTube 视频链接。");
      return;
    }
    setError("");
    setNotice("");
    let currentPhase: Phase = "metadata";
    setPhase(currentPhase);

    try {
      const video = await getMetadata(url.trim());
      setMetadata(video);
      if (video.warnings.length) setNotice(video.warnings.join(" "));

      let sourceText = transcript.trim();
      if (sourceMode === "auto" || !sourceText) {
        currentPhase = "transcript";
        setPhase(currentPhase);
        const result = await getTranscript(url.trim());
        sourceText = result.text;
        setTranscript(result.text);
        setTranscriptInfo(
          `${result.language_code} · ${result.is_generated ? "自动字幕" : "人工字幕"} · ${result.character_count.toLocaleString()} 字符`,
        );
      }

      currentPhase = "analyzing";
      setPhase(currentPhase);
      const result = await createPoster(video, sourceText, style, language);
      setContent(result.content);
      setModel(result.model);
      setNotice("海报已生成，点击标题或正文即可直接修改。 ");
    } catch (caught) {
      if (currentPhase === "transcript") {
        setSourceMode("manual");
        setTranscriptOpen(true);
      }
      setError(caught instanceof Error ? caught.message : "生成失败，请稍后重试。");
    } finally {
      setPhase("idle");
    }
  }

  async function exportPoster() {
    if (!posterRef.current || !content) return;
    setExporting(true);
    try {
      await document.fonts.ready;
      const backgroundColor = theme === "midnight" ? "#111814" : theme === "paper" ? "#f3eadb" : "#ffffff";
      const dataUrl = await toPng(posterRef.current, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor,
      });
      const link = document.createElement("a");
      const filename = content.headline.replace(/[\\/:*?"<>|]/g, "").slice(0, 60) || "YT2Poster";
      link.download = `${filename}.png`;
      link.href = dataUrl;
      link.click();
      setToast("PNG 海报已导出");
    } catch {
      setError("图片导出失败，请确认封面已加载完成后重试。");
    } finally {
      setExporting(false);
    }
  }

  async function copyPoster() {
    if (!content || !metadata) return;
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
      `原视频：https://www.youtube.com/watch?v=${metadata.video_id}`,
    ].join("\n");
    await navigator.clipboard.writeText(text);
    setToast("海报文案已复制");
  }

  const progressIndex = phase === "metadata" ? 0 : phase === "transcript" ? 1 : 2;

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="site-brand" href="https://go.liquora.ai/" aria-label="Liquora 首页">
          <span className="site-logo">L</span>
          <span>LIQUORA<span className="brand-dot">.</span></span>
        </a>
        <div className="header-product">YT2POSTER <span>2.0</span></div>
        <div className={`ai-status ${health?.ai_configured ? "online" : ""}`}>
          <span className="status-dot" />
          {health === null ? "正在连接服务" : health.ai_configured ? health.model : "AI 等待配置"}
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="eyebrow"><Sparkles size={14} /> AI-POWERED STORYTELLING</div>
          <h1>把值得看的视频，<br /><em>变成值得分享的海报。</em></h1>
          <p>从 YouTube 字幕到结构化中文内容，一次生成、自由编辑、高清导出。</p>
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
                onChange={(event) => setUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !busy) void handleGenerate();
                }}
                placeholder="https://www.youtube.com/watch?v=…"
                disabled={busy}
              />
              {url && <Check size={17} className="input-check" />}
            </div>

            <div className="option-group">
              <span className="field-label">内容风格</span>
              <div className="segmented-control">
                <button className={style === "social" ? "active" : ""} onClick={() => setStyle("social")} disabled={busy}>
                  <Sparkles size={15} /> 社媒故事
                </button>
                <button className={style === "tech" ? "active" : ""} onClick={() => setStyle("tech")} disabled={busy}>
                  <Zap size={15} /> 技术笔记
                </button>
              </div>
            </div>

            <div className="option-row">
              <div>
                <span className="field-label">输出语言</span>
                <div className="small-segment">
                  <button className={language === "zh" ? "active" : ""} onClick={() => setLanguage("zh")} disabled={busy}>中文</button>
                  <button className={language === "en" ? "active" : ""} onClick={() => setLanguage("en")} disabled={busy}>English</button>
                </div>
              </div>
              <div>
                <span className="field-label">字幕来源</span>
                <div className="small-segment">
                  <button className={sourceMode === "auto" ? "active" : ""} onClick={() => setSourceMode("auto")} disabled={busy}>自动</button>
                  <button className={sourceMode === "manual" ? "active" : ""} onClick={() => { setSourceMode("manual"); setTranscriptOpen(true); }} disabled={busy}>手动</button>
                </div>
              </div>
            </div>

            <div className={`transcript-box ${transcriptOpen ? "open" : ""}`}>
              <button className="transcript-toggle" onClick={() => setTranscriptOpen(!transcriptOpen)}>
                <span><FileText size={16} /> 查看或粘贴转录文本</span>
                <ChevronDown size={16} />
              </button>
              {transcriptOpen && (
                <div className="transcript-content">
                  <textarea
                    value={transcript}
                    onChange={(event) => { setTranscript(event.target.value); setSourceMode("manual"); }}
                    placeholder="自动字幕不可用时，将视频转录文本粘贴到这里…"
                    rows={7}
                    disabled={busy}
                  />
                  <span>{transcriptInfo || `${transcript.length.toLocaleString()} 字符`}</span>
                </div>
              )}
            </div>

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
              disabled={busy || health?.ai_configured === false}
            >
              {busy ? <Loader2 className="spin" size={19} /> : <Sparkles size={19} />}
              {busy ? phaseCopy[phase] : content ? "重新生成海报" : "生成我的海报"}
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

          <section className="preview-panel" aria-label="海报工作区">
            <div className="preview-toolbar">
              <div className="preview-title"><ImageIcon size={17} /><span>海报预览</span>{content && <span className="editable-badge">可直接编辑</span>}</div>
              {content && (
                <div className="preview-actions">
                  <button onClick={() => void copyPoster()} title="复制文案"><Copy size={16} /><span>复制</span></button>
                  <button className="export-button" onClick={() => void exportPoster()} disabled={exporting}>
                    {exporting ? <Loader2 className="spin" size={16} /> : <Download size={16} />}
                    <span>{exporting ? "导出中" : "导出 PNG"}</span>
                  </button>
                </div>
              )}
            </div>

            {content && metadata ? (
              <>
                <div className="theme-bar">
                  <span><Palette size={15} /> 海报主题</span>
                  <div>{themes.map((item) => <button key={item.id} className={theme === item.id ? "active" : ""} onClick={() => setTheme(item.id)}><i className={`theme-swatch ${item.id}`} />{item.name}</button>)}</div>
                </div>
                <div className="poster-canvas"><Poster ref={posterRef} content={content} video={metadata} theme={theme} onChange={setContent} /></div>
                {model && <div className="generation-note">Generated by {model} · 点击文字即可修改</div>}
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
                <p>粘贴视频链接并点击生成<br />AI 会为你提炼摘要与精彩观点</p>
              </div>
            )}
          </section>
        </div>
      </main>

      <footer className="site-footer"><span>YT2Poster by Liquora AI</span><span>从长内容，到好内容。</span></footer>
      {toast && <div className="toast"><Check size={16} />{toast}</div>}
    </div>
  );
}

export default App;
