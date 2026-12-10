import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { getArtifacts } from "./api";
import type { ArtifactSummary } from "./types";

const dateFormat = new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const retentionMs = 7 * 24 * 60 * 60 * 1000;

interface PosterHistoryProps {
  latest: ArtifactSummary | null;
  disabled: boolean;
  selectedId?: string;
  onOpen: (id: string) => void;
}

export function PosterHistory({ latest, disabled, selectedId, onOpen }: PosterHistoryProps) {
  const [items, setItems] = useState<ArtifactSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getArtifacts().then((page) => {
      if (!active) return;
      setItems((previous) => [...previous, ...page.items.filter((item) => !previous.some((entry) => entry.id === item.id))]);
      setCursor(page.next_cursor);
    }).catch((caught: Error) => {
      if (active) setError(caught.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (latest) setItems((previous) => [latest, ...previous.filter((item) => item.id !== latest.id)]);
  }, [latest]);

  useEffect(() => {
    if (items.length === 0) return;
    const expiresAt = (item: ArtifactSummary) => new Date(item.created_at).getTime() + retentionMs;
    const delay = Math.max(0, Math.min(...items.map(expiresAt)) - Date.now());
    const timer = window.setTimeout(() => setItems((previous) => previous.filter((item) => expiresAt(item) > Date.now())), delay + 100);
    return () => window.clearTimeout(timer);
  }, [items]);

  async function load(next?: string) {
    setError("");
    setLoading(true);
    try {
      const page = await getArtifacts(next);
      setItems((previous) => next ? [...previous, ...page.items] : page.items);
      setCursor(page.next_cursor);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "历史海报暂时无法加载。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="poster-history" aria-labelledby="poster-history-heading">
      <div className="history-heading">
        <h2 id="poster-history-heading"><History size={18} /> 历史海报</h2>
        <p>当前浏览器 · 保留 7 天</p>
      </div>
      {items.length > 0 && (
        <ul className="history-grid">
          {items.map((item) => (
            <li key={item.id}>
              <button type="button" className="history-card" aria-pressed={item.id === selectedId}
                onClick={() => onOpen(item.id)} disabled={disabled}>
                <img src={item.thumbnail_url} alt="" loading="lazy" />
                <div>
                  <strong>{item.headline}</strong>
                  <span>{item.video_title}</span>
                  <time dateTime={item.created_at}>{dateFormat.format(new Date(item.created_at))}</time>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {loading && <p role="status">正在加载历史海报…</p>}
      {!loading && !error && items.length === 0 && <p>生成的海报会显示在这里。</p>}
      {error && <p role="status">{error}</p>}
      {!loading && (cursor || error) && (
        <button className="history-more" type="button" onClick={() => void load(error ? undefined : cursor ?? undefined)}>
          {error ? "重试" : "加载更多"}
        </button>
      )}
    </section>
  );
}
