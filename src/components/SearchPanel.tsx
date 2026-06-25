import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useSettingsStore } from "../store/settingsStore";
import { useFileSystem } from "../hooks/useFileSystem";

interface SearchResult {
  path: string;
  line_number: number;
  preview: string;
}

interface SearchPanelProps {
  onClose: () => void;
}

function highlight(text: string, query: string) {
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="search-mark">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  );
}

export function SearchPanel({ onClose }: SearchPanelProps) {
  const { vaultPath } = useSettingsStore();
  const { openFileByPath } = useFileSystem();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 10);
  }, []);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!query.trim() || !vaultPath) { setResults([]); return; }
    timer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await invoke<SearchResult[]>("search_vault", { query: query.trim(), vaultPath });
        setResults(res);
      } catch (e) {
        console.error("search_vault failed:", e);
      } finally {
        setSearching(false);
      }
    }, 300);
  }, [query, vaultPath]);

  // Group results by file
  const grouped = results.reduce<Map<string, SearchResult[]>>((acc, r) => {
    const list = acc.get(r.path) ?? [];
    list.push(r);
    acc.set(r.path, list);
    return acc;
  }, new Map());

  return (
    <div className="search-panel">
      <div className="search-header">
        <span className="search-icon">⌕</span>
        <input
          ref={inputRef}
          className="search-input"
          placeholder="Search in vault..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="icon-btn" onClick={onClose} title="Close search">✕</button>
      </div>

      <div className="search-results">
        {searching && <div className="search-status">Searching…</div>}
        {!searching && query && results.length === 0 && (
          <div className="search-status">No results for "{query}"</div>
        )}
        {!searching && !query && (
          <div className="search-status">Type to search across all files</div>
        )}
        {[...grouped.entries()].map(([filePath, hits]) => {
          const name = filePath.split("/").pop()!;
          return (
            <div key={filePath} className="search-file-group">
              <button
                className="search-file-name"
                onClick={() => openFileByPath(filePath)}
                title={filePath}
              >
                {name}
                <span className="search-count">{hits.length}</span>
              </button>
              {hits.slice(0, 5).map((hit, i) => (
                <button
                  key={i}
                  className="search-hit"
                  onClick={() => openFileByPath(filePath)}
                >
                  <span className="search-lineno">:{hit.line_number}</span>
                  <span className="search-preview">{highlight(hit.preview, query)}</span>
                </button>
              ))}
              {hits.length > 5 && (
                <div className="search-more">+{hits.length - 5} more matches</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
