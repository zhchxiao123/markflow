import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useSettingsStore, type EditorTheme } from "../store/settingsStore";
import { useFileStore } from "../store/fileStore";
import { CLAUDE_MODELS } from "../types";

interface SettingsProps {
  visible: boolean;
  onClose: () => void;
}

const THEMES: { id: EditorTheme; label: string; desc: string }[] = [
  { id: "dark",          label: "Dark",         desc: "Deep dark with purple accent" },
  { id: "light",         label: "Light",        desc: "Clean white, easy on the eyes" },
  { id: "sepia",         label: "Sepia",        desc: "Warm amber, great for long reads" },
  { id: "high-contrast", label: "High Contrast", desc: "Max readability, WCAG AAA" },
];

export function Settings({ visible, onClose }: SettingsProps) {
  const {
    claudeApiKey, setClaudeApiKey,
    ollamaUrl, setOllamaUrl,
    ollamaModel, setOllamaModel,
    selectedModel, setSelectedModel,
    editorTheme, setEditorTheme,
    fontSize, setFontSize,
    wordGoal, setWordGoal,
    ghostTextEnabled, setGhostTextEnabled,
    customCss, setCustomCss,
  } = useSettingsStore();
  const { currentFilePath } = useFileStore();

  const [keyInput, setKeyInput] = useState(claudeApiKey);
  const [ollamaInput, setOllamaInput] = useState(ollamaUrl);
  const [ollamaModelInput, setOllamaModelInput] = useState(ollamaModel);
  const [showKey, setShowKey] = useState(false);

  function handleSave() {
    setClaudeApiKey(keyInput);
    setOllamaUrl(ollamaInput);
    setOllamaModel(ollamaModelInput);
    onClose();
  }

  async function handleExportHTML() {
    if (!currentFilePath) return;
    const editorEl = document.querySelector(".milkdown");
    const html = editorEl ? editorEl.innerHTML : "";
    const title = currentFilePath.split("/").pop() ?? "document";
    const full = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{max-width:720px;margin:40px auto;font-family:system-ui,sans-serif;line-height:1.7;color:#222}pre{background:#f5f5f5;padding:16px;border-radius:6px;overflow-x:auto}code{background:#f5f5f5;padding:2px 6px;border-radius:3px}img{max-width:100%}blockquote{border-left:3px solid #ccc;margin:0;padding-left:16px;color:#555}</style>
</head><body>${html}</body></html>`;
    const outPath = currentFilePath.replace(/\.md$/, ".html");
    try {
      await invoke("write_file", { path: outPath, content: full });
      alert(`Exported to:\n${outPath}`);
    } catch (e) {
      alert(`Export failed: ${e}`);
    }
  }

  if (!visible) return null;

  const isOllama = !selectedModel.startsWith("claude");

  return (
    <div className="command-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="settings-panel">
        <div className="settings-header">
          <h2>Settings</h2>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>

        {/* Theme */}
        <section className="settings-section">
          <h3>Theme</h3>
          <div className="theme-grid">
            {THEMES.map((t) => (
              <button
                key={t.id}
                className={`theme-btn theme-preview-${t.id} ${editorTheme === t.id ? "active" : ""}`}
                onClick={() => setEditorTheme(t.id)}
              >
                <span className="theme-btn-label">{t.label}</span>
                <span className="theme-btn-desc">{t.desc}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Font size */}
        <section className="settings-section">
          <h3>Font Size — <span style={{ color: "var(--accent)" }}>{fontSize}px</span></h3>
          <div className="font-size-row">
            <span style={{ fontSize: 12 }}>A</span>
            <input
              type="range" min={12} max={22} step={1}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="font-slider"
            />
            <span style={{ fontSize: 20 }}>A</span>
          </div>
        </section>

        {/* Word goal */}
        <section className="settings-section">
          <h3>Word Goal</h3>
          <p className="settings-hint">Set a daily writing target. 0 to disable.</p>
          <div className="font-size-row">
            <input
              type="number" min={0} max={50000} step={100}
              value={wordGoal}
              onChange={(e) => setWordGoal(Number(e.target.value))}
              className="settings-input"
              style={{ fontFamily: "inherit", maxWidth: 120 }}
            />
            <span style={{ fontSize: 12, color: "var(--text-2)" }}>words</span>
          </div>
        </section>

        {/* AI Model */}
        <section className="settings-section">
          <h3>AI Model</h3>
          <div className="model-grid">
            {CLAUDE_MODELS.map((m) => (
              <button
                key={m.id}
                className={`model-btn ${selectedModel === m.id ? "active" : ""}`}
                onClick={() => setSelectedModel(m.id)}
              >
                {m.name}
              </button>
            ))}
            <button
              className={`model-btn ${isOllama ? "active" : ""}`}
              onClick={() => setSelectedModel("ollama")}
            >
              Ollama (local)
            </button>
          </div>
        </section>

        {/* API Key */}
        {!isOllama && (
          <section className="settings-section">
            <h3>Claude API Key</h3>
            <p className="settings-hint">Stored locally, never shared.</p>
            <div className="input-row">
              <input
                type={showKey ? "text" : "password"}
                className="settings-input"
                placeholder="sk-ant-..."
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
              />
              <button className="icon-btn" onClick={() => setShowKey(!showKey)}>
                {showKey ? "○" : "●"}
              </button>
            </div>
          </section>
        )}

        {isOllama && (
          <section className="settings-section">
            <h3>Ollama Server</h3>
            <p className="settings-hint">Base URL for your local Ollama instance.</p>
            <input
              type="text"
              className="settings-input"
              value={ollamaInput}
              onChange={(e) => setOllamaInput(e.target.value)}
              placeholder="http://localhost:11434"
            />
            <h3 style={{ marginTop: 12 }}>Ollama Model</h3>
            <p className="settings-hint">Name of the model to use (must be pulled first via <code>ollama pull &lt;name&gt;</code>).</p>
            <input
              type="text"
              className="settings-input"
              value={ollamaModelInput}
              onChange={(e) => setOllamaModelInput(e.target.value)}
              placeholder="llama3.2"
            />
          </section>
        )}

        {/* Ghost Text */}
        <section className="settings-section">
          <h3>AI Ghost Text</h3>
          <p className="settings-hint">Show inline AI completions as you type. Press Tab to accept, Esc to dismiss.</p>
          <label className="toggle-row">
            <span>Enable ghost text</span>
            <input
              type="checkbox"
              checked={ghostTextEnabled}
              onChange={(e) => setGhostTextEnabled(e.target.checked)}
            />
          </label>
        </section>

        {/* Custom CSS */}
        <section className="settings-section">
          <h3>Custom CSS</h3>
          <p className="settings-hint">Override any styles. Applied instantly without restart.</p>
          <textarea
            className="custom-css-input"
            value={customCss}
            onChange={(e) => setCustomCss(e.target.value)}
            placeholder=".milkdown .ProseMirror { font-family: 'Georgia', serif; }"
            rows={6}
            spellCheck={false}
          />
        </section>

        {/* Export */}
        <section className="settings-section">
          <h3>Export</h3>
          <p className="settings-hint">Export the current document. PDF uses the system print dialog (Save as PDF on macOS).</p>
          <div className="export-btns">
            <button
              className="action-btn"
              onClick={() => { onClose(); setTimeout(() => window.print(), 100); }}
              disabled={!currentFilePath}
            >
              PDF (Print)
            </button>
            <button
              className="action-btn"
              onClick={handleExportHTML}
              disabled={!currentFilePath}
            >
              Export HTML
            </button>
          </div>
          {!currentFilePath && (
            <p className="settings-hint" style={{ marginTop: 6 }}>Open a file to enable export.</p>
          )}
        </section>

        <div className="settings-footer">
          <button className="action-btn primary" onClick={handleSave}>Save</button>
          <button className="action-btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
