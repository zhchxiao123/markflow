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
import { useChatStore } from "./store/chatStore";
import { useFileSystem } from "./hooks/useFileSystem";
import "./styles/globals.css";

function App() {
  const [commandBarVisible, setCommandBarVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [switcherVisible, setSwitcherVisible] = useState(false);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [selectedText, setSelectedText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [chatDragging, setChatDragging] = useState(false);
  const [dropHighlight, setDropHighlight] = useState(false);

  const {
    editorTheme,
    vaultPath,
    sidebarWidth,
    setSidebarWidth,
    chatWidth,
    setChatWidth,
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
  const { init: initChatStore } = useChatStore();
  const dragStartX = useRef(0);
  const dragStartW = useRef(0);
  const chatDragStartX = useRef(0);
  const chatDragStartW = useRef(0);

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

  // Load chat sessions from disk
  useEffect(() => { initChatStore(); }, []);

  // Restore vault on startup
  useEffect(() => {
    if (vaultPath) refreshVault(vaultPath);
  }, []);

  // Open file passed by the OS (double-click / "Open With" / default app).
  // Two paths:
  //   1. Cold launch — RunEvent::Opened fires before the webview is ready, so the
  //      Rust side stores the path in PendingFile state. We query it once on mount.
  //   2. Hot launch  — app is already running; Rust emits "open-file" directly.
  useEffect(() => {
    invoke<string | null>("get_startup_file").then((path) => {
      if (path) openFileByPath(path);
    });
  }, []);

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

  const onChatResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      chatDragStartX.current = e.clientX;
      chatDragStartW.current = chatWidth;
      setChatDragging(true);
    },
    [chatWidth]
  );

  useEffect(() => {
    if (!chatDragging) return;
    const onMove = (e: MouseEvent) => {
      // Dragging left = chat wider; dragging right = chat narrower
      const delta = e.clientX - chatDragStartX.current;
      const next = Math.min(520, Math.max(260, chatDragStartW.current - delta));
      setChatWidth(next);
    };
    const onUp = () => setChatDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [chatDragging]);

  // Right panel: outline OR chat (mutually exclusive)
  const rightPanel = chatVisible ? "chat" : outlineVisible ? "outline" : null;

  return (
    <div
      className={`app-layout theme-${editorTheme}${focusMode ? " focus-mode" : ""}`}
      style={{ cursor: (dragging || chatDragging) ? "col-resize" : undefined }}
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
              <button className="topbar-btn" onClick={() => window.print()} title="Export PDF">PDF</button>
            </>
          )}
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
        {rightPanel === "chat" && (
          <>
            <div
              className={`resize-handle${chatDragging ? " dragging" : ""}`}
              onMouseDown={onChatResizeStart}
            />
            <ChatSidebar visible={true} width={chatWidth} />
          </>
        )}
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
