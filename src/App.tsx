import { useState, useEffect, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { Sidebar } from "./components/Sidebar";
import { Editor } from "./components/Editor";
import { CommandBar } from "./components/CommandBar";
import { Settings } from "./components/Settings";
import { QuickSwitcher } from "./components/QuickSwitcher";
import { OutlinePanel } from "./components/OutlinePanel";
import { ChatSidebar } from "./components/ChatSidebar";
import { HistoryPanel } from "./components/HistoryPanel";
import { useSettingsStore } from "./store/settingsStore";
import { useFileStore } from "./store/fileStore";
import { useFileSystem } from "./hooks/useFileSystem";
import "./styles/globals.css";

function App() {
  const [commandBarVisible, setCommandBarVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [switcherVisible, setSwitcherVisible] = useState(false);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [selectedText, setSelectedText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [dropHighlight, setDropHighlight] = useState(false);

  const {
    editorTheme,
    vaultPath,
    sidebarWidth,
    setSidebarWidth,
    outlineVisible,
    setOutlineVisible,
    focusMode,
    setFocusMode,
    chatVisible,
    setChatVisible,
    customCss,
  } = useSettingsStore();
  const { currentFilePath, currentContent } = useFileStore();
  const { refreshVault, openFileByPath } = useFileSystem();
  const dragStartX = useRef(0);
  const dragStartW = useRef(0);

  // Apply theme
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", editorTheme);
  }, [editorTheme]);

  // Apply custom CSS
  useEffect(() => {
    let el = document.getElementById("markflow-custom-css");
    if (!el) {
      el = document.createElement("style");
      el.id = "markflow-custom-css";
      document.head.appendChild(el);
    }
    el.textContent = customCss;
  }, [customCss]);

  // Restore vault on startup
  useEffect(() => {
    if (vaultPath) refreshVault(vaultPath);
  }, []);

  // Open file passed by the OS (double-click / "Open With" / default app)
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<string>("open-file", (event) => {
      openFileByPath(event.payload);
    }).then((fn) => { unlisten = fn; });
    return () => unlisten?.();
  }, [openFileByPath]);

  // File drag-and-drop: open .md files dragged into the window
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWebview().onDragDropEvent((event) => {
      const type = event.payload.type;
      if (type === "enter" || type === "over") {
        setDropHighlight(true);
      } else if (type === "drop") {
        setDropHighlight(false);
        const paths = (event.payload as { type: "drop"; paths: string[] }).paths;
        paths.filter((p) => p.endsWith(".md")).forEach((p) => openFileByPath(p));
      } else {
        setDropHighlight(false);
      }
    }).then((fn) => { unlisten = fn; });
    return () => unlisten?.();
  }, [openFileByPath]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === "k") {
        e.preventDefault();
        setSelectedText(window.getSelection()?.toString() ?? "");
        setCommandBarVisible(true);
      }
      if (mod && e.key === ",") { e.preventDefault(); setSettingsVisible(true); }
      if (mod && e.key === "p") { e.preventDefault(); setSwitcherVisible(true); }
      if (mod && e.shiftKey && e.key === "F") { e.preventDefault(); setFocusMode(!focusMode); }
      if (mod && e.shiftKey && e.key === "C") { e.preventDefault(); setChatVisible(!chatVisible); }
      if (e.key === "Escape" && focusMode) setFocusMode(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [focusMode, chatVisible]);

  // Save version snapshot on file save
  useEffect(() => {
    const handler = async () => {
      if (!currentFilePath || !vaultPath) return;
      try {
        await invoke("save_version", {
          filePath: currentFilePath,
          content: currentContent,
          vaultPath,
        });
      } catch { /* silent */ }
    };
    window.addEventListener("markflow:saved", handler);
    return () => window.removeEventListener("markflow:saved", handler);
  }, [currentFilePath, currentContent, vaultPath]);

  async function handleExportHTML() {
    if (!currentFilePath) return;
    const editorEl = document.querySelector(".milkdown");
    const html = editorEl ? editorEl.innerHTML : `<pre>${currentContent}</pre>`;
    const title = currentFilePath.split("/").pop() ?? "document";
    const full = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{max-width:720px;margin:40px auto;font-family:system-ui,sans-serif;line-height:1.7;color:#222}pre{background:#f5f5f5;padding:16px;border-radius:6px;overflow-x:auto}img{max-width:100%}</style>
</head><body>${html}</body></html>`;
    const outPath = currentFilePath.replace(/\.md$/, ".html");
    try {
      await invoke("write_file", { path: outPath, content: full });
      alert(`Exported to:\n${outPath}`);
    } catch (e) {
      alert(`Export failed: ${e}`);
    }
  }

  const onResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      dragStartX.current = e.clientX;
      dragStartW.current = sidebarWidth;
      setDragging(true);
    },
    [sidebarWidth]
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      const delta = e.clientX - dragStartX.current;
      const next = Math.min(480, Math.max(160, dragStartW.current + delta));
      setSidebarWidth(next);
    };
    const onUp = () => setDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [dragging]);

  // Right panel: outline OR chat (mutually exclusive)
  const rightPanel = chatVisible ? "chat" : outlineVisible ? "outline" : null;

  return (
    <div
      className={`app-layout theme-${editorTheme}${focusMode ? " focus-mode" : ""}`}
      style={{ cursor: dragging ? "col-resize" : undefined }}
    >
      {dropHighlight && (
        <div className="drop-overlay">
          <div className="drop-overlay-label">Drop .md files to open</div>
        </div>
      )}
      <div className="topbar">
        <span className="app-name">Markflow</span>
        <div className="topbar-actions">
          <button className="topbar-btn" onClick={() => setSwitcherVisible(true)} title="Quick open (⌘P)">⌘P</button>
          <button
            className={`topbar-btn ${outlineVisible && !chatVisible ? "active" : ""}`}
            onClick={() => { setOutlineVisible(!outlineVisible); setChatVisible(false); }}
            title="Document outline"
          >≡</button>
          <button
            className={`topbar-btn ${chatVisible ? "active" : ""}`}
            onClick={() => { setChatVisible(!chatVisible); setOutlineVisible(false); }}
            title="AI Chat (⌘⇧C)"
          >✦</button>
          <button
            className={`topbar-btn ${focusMode ? "active" : ""}`}
            onClick={() => setFocusMode(!focusMode)}
            title="Focus mode (⌘⇧F)"
          >⊙</button>
          {currentFilePath && (
            <>
              <button className="topbar-btn" onClick={() => setHistoryVisible(true)} title="Version history">⟲</button>
              <div className="export-group">
                <button className="topbar-btn" onClick={() => window.print()} title="Export PDF">PDF</button>
                <button className="topbar-btn" onClick={handleExportHTML} title="Export HTML">HTML</button>
              </div>
            </>
          )}
          <button
            className="topbar-btn"
            onClick={() => { setSelectedText(window.getSelection()?.toString() ?? ""); setCommandBarVisible(true); }}
            title="AI Commands (⌘K)"
          >✦ AI</button>
          <button className="topbar-btn" onClick={() => setSettingsVisible(true)} title="Settings (⌘,)">⚙</button>
        </div>
      </div>

      <div className="main-area">
        <Sidebar width={sidebarWidth} />
        <div className={`resize-handle ${dragging ? "dragging" : ""}`} onMouseDown={onResizeStart} />
        <Editor
          onAICommand={(text) => { setSelectedText(text); setCommandBarVisible(true); }}
        />
        {rightPanel === "outline" && <OutlinePanel visible={true} />}
        {rightPanel === "chat" && <ChatSidebar visible={true} />}
      </div>

      <QuickSwitcher
        visible={switcherVisible}
        onClose={() => setSwitcherVisible(false)}
        onSelect={openFileByPath}
      />
      <CommandBar
        visible={commandBarVisible}
        selectedText={selectedText}
        onClose={() => setCommandBarVisible(false)}
        onInsert={(text) => window.dispatchEvent(new CustomEvent("markflow:insert", { detail: { text } }))}
      />
      <HistoryPanel visible={historyVisible} onClose={() => setHistoryVisible(false)} />
      <Settings visible={settingsVisible} onClose={() => setSettingsVisible(false)} />
    </div>
  );
}

export default App;
