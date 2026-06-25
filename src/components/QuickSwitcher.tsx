import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { FileEntry } from "../types";
import { useSettingsStore } from "../store/settingsStore";

interface QuickSwitcherProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (path: string) => void;
}

export function QuickSwitcher({ visible, onClose, onSelect }: QuickSwitcherProps) {
  const { vaultPath } = useSettingsStore();
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!visible) {
      setQuery("");
      setActiveIdx(0);
      return;
    }
    setTimeout(() => inputRef.current?.focus(), 10);
    if (!vaultPath) return;
    invoke<FileEntry[]>("list_files_recursive", { path: vaultPath })
      .then(setFiles)
      .catch(console.error);
  }, [visible, vaultPath]);

  const filtered = (() => {
    const q = query.toLowerCase();
    const list = q
      ? files.filter((f) => f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q))
      : files;
    return list.slice(0, 9);
  })();

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!visible) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onClose(); return; }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => Math.min(i + 1, filtered.length - 1));
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => Math.max(i - 1, 0));
      }
      if (e.key === "Enter" && filtered[activeIdx]) {
        onSelect(filtered[activeIdx].path);
        onClose();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [visible, filtered, activeIdx, onClose, onSelect]);

  if (!visible) return null;

  const vaultRoot = vaultPath ?? "";

  return (
    <div className="command-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="quick-switcher">
        <div className="qs-input-row">
          <span className="qs-icon">◈</span>
          <input
            ref={inputRef}
            className="qs-input"
            placeholder="Jump to file..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="qs-hint">↑↓ navigate · Enter open · Esc close</kbd>
        </div>
        <div className="qs-results">
          {filtered.length === 0 ? (
            <div className="qs-empty">{vaultPath ? "No matching files" : "Open a folder first"}</div>
          ) : (
            filtered.map((f, i) => {
              const rel = f.path.startsWith(vaultRoot)
                ? f.path.slice(vaultRoot.length + 1)
                : f.path;
              const dir = rel.includes("/") ? rel.replace(/\/[^/]+$/, "") : "";
              return (
                <div
                  key={f.path}
                  className={`qs-item ${i === activeIdx ? "active" : ""}`}
                  onMouseEnter={() => setActiveIdx(i)}
                  onClick={() => { onSelect(f.path); onClose(); }}
                >
                  <span className="qs-name">{f.name.replace(/\.md$/, "")}</span>
                  {dir && <span className="qs-path">{dir}</span>}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
