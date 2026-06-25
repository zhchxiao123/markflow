import { useEffect, useRef, useCallback, useState } from "react";
import { Milkdown, MilkdownProvider, useEditor, useInstance } from "@milkdown/react";
import { Crepe } from "@milkdown/crepe";
import { listenerCtx } from "@milkdown/kit/plugin/listener";
import { remarkPluginsCtx, editorViewCtx } from "@milkdown/core";
import { writeFile } from "@tauri-apps/plugin-fs";
import "@milkdown/crepe/theme/common/style.css";
import "@milkdown/crepe/theme/classic-dark.css";
import "katex/dist/katex.min.css";
import { useFileStore } from "../store/fileStore";
import { useFileSystem } from "../hooks/useFileSystem";
import { useSettingsStore } from "../store/settingsStore";
import { useAI } from "../hooks/useAI";
import { Toolbar } from "./Toolbar";
import { StatusBar } from "./StatusBar";
import { remarkWikiLinksPlugin } from "../plugins/wikiLink";

function RecentFiles() {
  const { recentFiles } = useSettingsStore();
  const { openFileByPath, openVault } = useFileSystem();

  if (recentFiles.length === 0) {
    return (
      <div className="editor-empty">
        <div className="editor-empty-content">
          <h2>Markflow</h2>
          <p>Open a folder from the sidebar to start writing.</p>
          <p className="hint">⌘P to switch files · ⌘K for AI · ⌘\ to toggle source · ⌘, for settings</p>
          <button className="action-btn primary" style={{ marginTop: 20 }} onClick={openVault}>
            Open Folder
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="editor-empty">
      <div className="editor-empty-content">
        <h2>Markflow</h2>
        <p className="hint" style={{ marginBottom: 16 }}>Recent files</p>
        <div className="recent-files">
          {recentFiles.slice(0, 8).map((p) => {
            const name = p.split("/").pop() ?? p;
            const dir = p.includes("/") ? p.replace(/\/[^/]+$/, "").split("/").pop() : "";
            return (
              <button key={p} className="recent-file-item" onClick={() => openFileByPath(p)}>
                <span className="recent-file-name">{name.replace(/\.md$/, "")}</span>
                {dir && <span className="recent-file-dir">{dir}</span>}
              </button>
            );
          })}
        </div>
        <p className="hint" style={{ marginTop: 20 }}>⌘P to open any file</p>
      </div>
    </div>
  );
}

function EditorCore({ initialContent, onWikiClick }: { initialContent: string; onWikiClick: (t: string) => void }) {
  const { updateContent } = useFileStore();
  const onWikiRef = useRef(onWikiClick);
  onWikiRef.current = onWikiClick;
  const [, getInstance] = useInstance();

  // Handle markflow:insert — insert AI output at current cursor position
  useEffect(() => {
    const handler = (e: Event) => {
      const text = (e as CustomEvent<{ text: string }>).detail?.text;
      if (!text) return;
      const instance = getInstance();
      if (!instance) return;
      instance.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const { state, dispatch } = view;
        dispatch(state.tr.insertText(text, state.selection.from, state.selection.to));
        view.focus();
      });
    };
    window.addEventListener("markflow:insert", handler);
    return () => window.removeEventListener("markflow:insert", handler);
  }, [getInstance]);

  useEditor((container) => {
    const crepe = new Crepe({
      root: container,
      defaultValue: initialContent,
      features: {
        [Crepe.Feature.Toolbar]: false,
        [Crepe.Feature.ImageBlock]: false,
        [Crepe.Feature.BlockEdit]: false,
      },
    });

    crepe.editor.config((ctx) => {
      // Inject wiki link remark plugin
      ctx.get(remarkPluginsCtx).push(remarkWikiLinksPlugin as never);

      ctx.get(listenerCtx).markdownUpdated((_, markdown) => {
        updateContent(markdown);
      });
    });

    return crepe;
  }, []);

  // Handle wiki link clicks via event delegation on the Milkdown container
  const containerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = document.querySelector(".milkdown");
    if (!el) return;
    const handler = (e: Event) => {
      const target = (e.target as HTMLElement).closest("a");
      if (!target) return;
      const href = target.getAttribute("href") ?? "";
      if (href.startsWith("wiki:")) {
        e.preventDefault();
        onWikiRef.current(decodeURIComponent(href.slice(5)));
      }
    };
    el.addEventListener("click", handler);
    containerRef.current = el as HTMLDivElement;
    return () => el.removeEventListener("click", handler);
  }, []);

  return <Milkdown />;
}

interface EditorProps {
  onAICommand: (selectedText: string) => void;
}

function EditorTabBar() {
  const { tabs, currentFilePath, closeTab, setActiveTab } = useFileStore();
  if (tabs.length === 0) return null;

  return (
    <div className="editor-tab-bar">
      {tabs.map((tab) => {
        const name = tab.path.split("/").pop() ?? tab.path;
        const isActive = tab.path === currentFilePath;
        return (
          <div
            key={tab.path}
            className={`editor-tab ${isActive ? "active" : ""}`}
            onClick={() => setActiveTab(tab.path)}
            title={tab.path}
          >
            <span className="editor-tab-name">{name.replace(/\.md$/, "")}</span>
            {tab.isDirty && <span className="editor-tab-dirty" title="Unsaved changes">●</span>}
            <button
              className="editor-tab-close"
              onClick={(e) => { e.stopPropagation(); closeTab(tab.path); }}
              title="Close"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function Editor({ onAICommand: _onAICommand }: EditorProps) {
  const { currentFilePath, currentContent, isDirty, updateContent } = useFileStore();
  const { saveFile, openWikiLink } = useFileSystem();
  const { editorMode, setEditorMode, fontSize, vaultPath, ghostTextEnabled } = useSettingsStore();
  const { streamCompletion, isReady } = useAI();
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ghostTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ghostText, setGhostText] = useState("");
  const [ghostAnchor, setGhostAnchor] = useState<{ top: number; left: number } | null>(null);

  // Cmd+S save / ⌘\ mode toggle
  useEffect(() => {
    const handler = async (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        if (currentFilePath && isDirty) {
          if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
          await saveFile(currentFilePath, currentContent);
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        setEditorMode(editorMode === "wysiwyg" ? "source" : "wysiwyg");
      }
      // Tab to accept ghost text
      if (e.key === "Tab" && ghostText) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("markflow:insert", { detail: { text: ghostText } }));
        setGhostText("");
        setGhostAnchor(null);
      }
      if (e.key === "Escape" && ghostText) {
        setGhostText("");
        setGhostAnchor(null);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [currentFilePath, currentContent, isDirty, editorMode, ghostText]);

  // Auto-save 1.5s after last change
  useEffect(() => {
    if (!currentFilePath || !isDirty) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      saveFile(currentFilePath, currentContent);
    }, 1500);
    return () => { if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current); };
  }, [currentContent, isDirty]);

  // Ghost text: debounce 1s after user stops typing, call AI for completion
  useEffect(() => {
    if (!ghostTextEnabled || !isReady || !currentFilePath || editorMode !== "wysiwyg") return;
    setGhostText("");
    if (ghostTimer.current) clearTimeout(ghostTimer.current);
    ghostTimer.current = setTimeout(async () => {
      // Need at least a few chars of content to have something to continue
      if (currentContent.trim().length < 4) return;
      const lines = currentContent.split("\n").filter((l) => l.trim());
      const lastLines = lines.slice(-6).join("\n");

      // Capture cursor position NOW (before async), while selection is still valid
      let anchor: { top: number; left: number } | null = null;
      const sel = window.getSelection();
      if (sel?.rangeCount) {
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        // rect is non-zero only when cursor is visible in the viewport
        if (rect.top > 0 || rect.left > 0) {
          anchor = { top: rect.bottom + 8, left: rect.left };
        }
      }
      // Fallback: bottom-left of the editor scroll area
      if (!anchor) {
        const editorEl = document.querySelector(".editor-scroll");
        if (editorEl) {
          const r = editorEl.getBoundingClientRect();
          anchor = { top: r.bottom - 120, left: r.left + 60 };
        }
      }

      try {
        let result = "";
        await streamCompletion({
          systemPrompt:
            "You are an inline writing assistant. Continue the user's text naturally with 1-2 sentences. Output ONLY the continuation text, no explanation, no markdown syntax, no quotes.",
          userPrompt: lastLines,
          maxTokens: 80,
          onChunk: (c) => { result += c; },
        });
        const suggestion = result.trim().split("\n")[0] ?? "";
        if (!suggestion) return;
        setGhostText(" " + suggestion);
        setGhostAnchor(anchor);
      } catch (err) {
        console.warn("[ghost text] completion failed:", err);
      }
    }, 2500);
    return () => { if (ghostTimer.current) clearTimeout(ghostTimer.current); };
  }, [currentContent, ghostTextEnabled, isReady, editorMode, currentFilePath]);

  const handleSourceChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    updateContent(e.target.value);
  }, [updateContent]);

  const handleImagePaste = useCallback(async (e: ClipboardEvent) => {
    if (!currentFilePath || !vaultPath) return;
    const items = Array.from(e.clipboardData?.items ?? []);
    const imgItem = items.find((it) => it.type.startsWith("image/"));
    if (!imgItem) return;
    e.preventDefault();
    const file = imgItem.getAsFile();
    if (!file) return;
    const ext = file.type.split("/")[1] ?? "png";
    const name = `img-${Date.now()}.${ext}`;
    const assetsDir = `${vaultPath}/assets`;
    const imgPath = `${assetsDir}/${name}`;
    try {
      const buf = await file.arrayBuffer();
      await writeFile(imgPath, new Uint8Array(buf));
      const mdLink = `![${name}](./assets/${name})`;
      window.dispatchEvent(new CustomEvent("markflow:insert", { detail: { text: mdLink } }));
    } catch (err) {
      console.error("Image paste failed:", err);
    }
  }, [currentFilePath, vaultPath]);

  useEffect(() => {
    const handler = (e: Event) => handleImagePaste(e as unknown as ClipboardEvent);
    window.addEventListener("paste", handler);
    return () => window.removeEventListener("paste", handler);
  }, [handleImagePaste]);

  // Source mode: handle markflow:insert by splicing text into the textarea at cursor
  const sourceRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    if (editorMode !== "source") return;
    const handler = (e: Event) => {
      const text = (e as CustomEvent<{ text: string }>).detail?.text;
      if (!text) return;
      const ta = sourceRef.current;
      if (!ta) return;
      const start = ta.selectionStart ?? ta.value.length;
      const end = ta.selectionEnd ?? start;
      const next = ta.value.slice(0, start) + text + ta.value.slice(end);
      updateContent(next);
      // restore cursor after inserted text
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + text.length;
        ta.focus();
      });
    };
    window.addEventListener("markflow:insert", handler);
    return () => window.removeEventListener("markflow:insert", handler);
  }, [editorMode, updateContent]);

  if (!currentFilePath) {
    return (
      <div className="editor-wrapper" style={{ "--editor-font-size": `${fontSize}px` } as React.CSSProperties}>
        <EditorTabBar />
        <RecentFiles />
      </div>
    );
  }

  return (
    <div className="editor-wrapper" style={{ "--editor-font-size": `${fontSize}px` } as React.CSSProperties}>
      <EditorTabBar />
      <MilkdownProvider key={`${currentFilePath}-${editorMode}`}>
        <div className="editor-titlebar">
          <Toolbar editorMode={editorMode} onModeChange={setEditorMode} />
        </div>

        <div className="editor-scroll">
          {editorMode === "source" ? (
            <textarea
              ref={sourceRef}
              className="source-editor"
              value={currentContent}
              onChange={handleSourceChange}
              spellCheck={false}
              style={{ fontSize }}
            />
          ) : (
            <EditorCore initialContent={currentContent} onWikiClick={openWikiLink} />
          )}
        </div>
      </MilkdownProvider>

      {/* Ghost text floating suggestion */}
      {ghostText && ghostAnchor && (
        <div
          className="ghost-suggestion"
          style={{ top: ghostAnchor.top, left: ghostAnchor.left }}
        >
          <span className="ghost-suggestion-text">{ghostText}</span>
          <kbd className="ghost-hint">Tab</kbd>
          <span className="ghost-hint-text"> to accept</span>
          <button className="ghost-dismiss" onClick={() => { setGhostText(""); setGhostAnchor(null); }}>✕</button>
        </div>
      )}

      <StatusBar content={currentContent} mode={editorMode} />
    </div>
  );
}
