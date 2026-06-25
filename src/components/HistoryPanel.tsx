import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useFileStore } from "../store/fileStore";
import { useSettingsStore } from "../store/settingsStore";

interface VersionEntry {
  timestamp: string;
  path: string;
  size: number;
}

interface HistoryPanelProps {
  visible: boolean;
  onClose: () => void;
}

function formatTs(secs: string): string {
  const ms = parseInt(secs, 10) * 1000;
  if (isNaN(ms)) return secs;
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function HistoryPanel({ visible, onClose }: HistoryPanelProps) {
  const { currentFilePath, updateContent, markSaved } = useFileStore();
  const { vaultPath } = useSettingsStore();
  const [versions, setVersions] = useState<VersionEntry[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewTs, setPreviewTs] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible || !currentFilePath || !vaultPath) return;
    setLoading(true);
    invoke<VersionEntry[]>("list_versions", { filePath: currentFilePath, vaultPath })
      .then(setVersions)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [visible, currentFilePath, vaultPath]);

  async function handlePreview(v: VersionEntry) {
    try {
      const content = await invoke<string>("read_file", { path: v.path });
      setPreview(content);
      setPreviewTs(v.timestamp);
    } catch (e) {
      console.error(e);
    }
  }

  async function handleRestore(v: VersionEntry) {
    if (!window.confirm(`Restore to version from ${formatTs(v.timestamp)}? Current content will be overwritten.`)) return;
    try {
      const content = await invoke<string>("read_file", { path: v.path });
      if (!currentFilePath) return;
      await invoke("write_file", { path: currentFilePath, content });
      updateContent(content);
      markSaved();
      onClose();
    } catch (e) {
      alert(`Restore failed: ${e}`);
    }
  }

  if (!visible) return null;

  return (
    <div className="command-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="history-panel">
        <div className="history-header">
          <h2>Version History</h2>
          <span className="history-file">{currentFilePath?.split("/").pop()}</span>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>

        <div className="history-body">
          <div className="history-list">
            {loading && <div className="history-empty">Loading…</div>}
            {!loading && versions.length === 0 && (
              <div className="history-empty">No versions yet.<br />Versions are saved automatically.</div>
            )}
            {versions.map((v, i) => (
              <div
                key={i}
                className={`history-item ${previewTs === v.timestamp ? "active" : ""}`}
                onClick={() => handlePreview(v)}
              >
                <span className="history-ts">{formatTs(v.timestamp)}</span>
                <span className="history-size">{(v.size / 1024).toFixed(1)} KB</span>
                <button
                  className="action-btn"
                  onClick={(e) => { e.stopPropagation(); handleRestore(v); }}
                  title="Restore this version"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>

          {preview !== null && (
            <div className="history-preview">
              <div className="history-preview-label">Preview — {formatTs(previewTs)}</div>
              <pre className="history-preview-content">{preview}</pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
