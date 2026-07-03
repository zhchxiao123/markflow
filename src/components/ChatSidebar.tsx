import { useState, useRef, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useAI } from "../hooks/useAI";
import { useFileStore } from "../store/fileStore";
import { useSettingsStore } from "../store/settingsStore";
import { useChatStore, ChatMessage, formatDateLabel } from "../store/chatStore";
import { MarkdownContent } from "./MarkdownContent";
import type { FileEntry } from "../types";

interface AttachedFile {
  path: string;
  name: string;
}

interface ChatSidebarProps {
  visible: boolean;
  width?: number;
}

export function ChatSidebar({ visible, width }: ChatSidebarProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [includeFileContext, setIncludeFileContext] = useState(true);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [filePicker, setFilePicker] = useState<{ query: string } | null>(null);
  const [pickerIndex, setPickerIndex] = useState(0);
  const [vaultFiles, setVaultFiles] = useState<AttachedFile[]>([]);

  const { streamCompletion, isReady } = useAI();
  const { currentContent, currentFilePath } = useFileStore();
  const { selectedModel, ollamaModel, vaultPath } = useSettingsStore();
  const { upsertSession, loadSession, deleteSession, newSession, sessions, currentSessionId } =
    useChatStore();

  const isOllama = !selectedModel.startsWith("claude");
  const activeModel = isOllama ? ollamaModel || "llama3.2" : selectedModel;
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Load all vault files for @ picker
  useEffect(() => {
    if (!vaultPath) return;
    invoke<FileEntry[]>("list_files_recursive", { path: vaultPath })
      .then((entries) =>
        setVaultFiles(entries.map((e) => ({ name: e.name, path: e.path })))
      )
      .catch(() => {});
  }, [vaultPath]);

  // Reset on file switch
  useEffect(() => {
    setMessages([]);
    setAttachedFiles([]);
    newSession();
  }, [currentFilePath]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (!visible) return null;

  // Files shown in the picker, filtered by query
  const pickerFiles = filePicker
    ? vaultFiles
        .filter((f) => {
          const q = filePicker.query.toLowerCase();
          return !q || f.name.toLowerCase().includes(q);
        })
        .filter((f) => !attachedFiles.some((a) => a.path === f.path))
        .slice(0, 8)
    : [];

  function handleNewChat() {
    setMessages([]);
    setAttachedFiles([]);
    newSession();
    setShowHistory(false);
  }

  function handleLoadSession(id: string) {
    const session = loadSession(id);
    if (session) {
      setMessages(session.messages);
      setShowHistory(false);
    }
  }

  function removeAttached(path: string) {
    setAttachedFiles((prev) => prev.filter((f) => f.path !== path));
  }

  const selectPickerFile = useCallback(
    (file: AttachedFile) => {
      // Remove the @query fragment from the input
      const cursor = inputRef.current?.selectionStart ?? input.length;
      const before = input.slice(0, cursor).replace(/@\S*$/, "");
      const after = input.slice(cursor);
      setInput(before + after);
      setAttachedFiles((prev) =>
        prev.some((f) => f.path === file.path) ? prev : [...prev, file]
      );
      setFilePicker(null);
      setPickerIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    },
    [input]
  );

  function handleInputChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const val = e.target.value;
    setInput(val);

    // Auto-grow
    const el = e.target;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";

    // @ file picker detection
    const cursor = e.target.selectionStart ?? val.length;
    const before = val.slice(0, cursor);
    const match = before.match(/@(\S*)$/);
    if (match) {
      setFilePicker({ query: match[1] });
      setPickerIndex(0);
    } else {
      setFilePicker(null);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    // File picker navigation
    if (filePicker && pickerFiles.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setPickerIndex((i) => Math.min(i + 1, pickerFiles.length - 1));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setPickerIndex((i) => Math.max(i - 1, 0));
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        selectPickerFile(pickerFiles[pickerIndex]);
        return;
      }
      if (e.key === "Escape") {
        setFilePicker(null);
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey && !filePicker) {
      e.preventDefault();
      handleSend();
    }
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || streaming) return;

    setInput("");
    setFilePicker(null);
    if (inputRef.current) inputRef.current.style.height = "auto";

    // Read attached files before starting the stream
    const attachedContents = await Promise.all(
      attachedFiles.map(async (f) => {
        try {
          const content = await invoke<string>("read_file", { path: f.path });
          return { name: f.name, content: content.slice(0, 3000) };
        } catch {
          return { name: f.name, content: "(unable to read file)" };
        }
      })
    );

    const priorMessages = [...messages];
    const userMsg: ChatMessage = { role: "user", content: text };
    const withUser = [...messages, userMsg];
    setMessages((prev) => [...prev, userMsg]);
    setStreaming(true);

    let accumulated = "";
    setMessages((prev) => [...prev, { role: "assistant", content: "" }]);

    try {
      await streamCompletion({
        systemPrompt: buildSystemPrompt(
          currentContent,
          includeFileContext,
          attachedContents
        ),
        history: priorMessages,
        userPrompt: text,
        onChunk: (chunk) => {
          accumulated += chunk;
          setMessages((prev) => {
            const next = [...prev];
            next[next.length - 1] = { role: "assistant", content: accumulated };
            return next;
          });
        },
      });
      const finalMessages: ChatMessage[] = [
        ...withUser,
        { role: "assistant", content: accumulated },
      ];
      upsertSession(finalMessages, currentFilePath ?? undefined);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = { role: "assistant", content: `⚠ ${msg}` };
        return next;
      });
    } finally {
      setStreaming(false);
    }
  }

  function handleInsert(content: string) {
    window.dispatchEvent(new CustomEvent("markflow:insert", { detail: { text: content } }));
  }

  // ── History view ──────────────────────────────────────────────────────────
  if (showHistory) {
    return (
      <aside className="chat-sidebar" style={width ? { width } : undefined}>
        <div className="chat-header">
          <button className="icon-btn" onClick={() => setShowHistory(false)} title="Back to chat">
            ←
          </button>
          <span className="chat-title">Chat Sessions</span>
          <button className="icon-btn" onClick={handleNewChat} title="New chat">
            ＋
          </button>
        </div>

        <div className="chat-session-list">
          {sessions.length === 0 && (
            <div className="chat-empty">
              <p>No saved sessions yet.</p>
              <p style={{ fontSize: 12 }}>Sessions are saved automatically after each reply.</p>
            </div>
          )}
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`chat-session-item ${s.id === currentSessionId ? "active" : ""}`}
              onClick={() => handleLoadSession(s.id)}
            >
              <div className="chat-session-title">{s.title}</div>
              <div className="chat-session-meta">
                <span>{formatDateLabel(s.updatedAt)}</span>
                {s.filePath && (
                  <span className="chat-session-file">{s.filePath.split("/").pop()}</span>
                )}
                <span className="chat-session-count">{s.messages.length} msgs</span>
              </div>
              <button
                className="icon-btn chat-session-delete"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteSession(s.id);
                }}
                title="Delete session"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </aside>
    );
  }

  // ── Main chat view ────────────────────────────────────────────────────────
  const hasContext = !!(currentFilePath || attachedFiles.length > 0);

  return (
    <aside className="chat-sidebar" style={width ? { width } : undefined}>
      <div className="chat-header">
        <span className="chat-title">✦ AI Chat</span>
        {isReady ? (
          <span className="chat-hint">{activeModel}</span>
        ) : (
          <span className="chat-hint">Set API key in ⚙ Settings</span>
        )}
        <button
          className="icon-btn"
          onClick={() => setShowHistory(true)}
          title={`Chat history (${sessions.length})`}
        >
          ◷
        </button>
        {messages.length > 0 && (
          <button className="icon-btn" onClick={handleNewChat} title="New chat">
            ⊘
          </button>
        )}
      </div>

      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>{currentFilePath ? "Ask anything about your document." : "Ask anything. Type @ to attach files."}</p>
            <div className="chat-suggestions">
              {(currentFilePath
                ? ["Summarize this document", "What are the key points?", "Improve the writing"]
                : ["Help me brainstorm ideas", "Write a template for me", "Explain a concept"]
              ).map((s) => (
                <button
                  key={s}
                  className="chat-suggest-btn"
                  onClick={() => {
                    setInput(s);
                    inputRef.current?.focus();
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`chat-message ${m.role}`}>
            <div className="chat-bubble">
              {m.role === "user" ? (
                m.content
              ) : m.content ? (
                <MarkdownContent content={m.content} />
              ) : streaming && i === messages.length - 1 ? (
                <span className="chat-typing">…</span>
              ) : null}
            </div>
            {m.role === "assistant" && m.content && !streaming && (
              <button
                className="chat-insert-btn"
                onClick={() => handleInsert(m.content)}
                title="Insert into document"
              >
                ↩ Insert
              </button>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Context chips bar */}
      {hasContext && (
        <div className="chat-context-bar">
          {currentFilePath && (
            <button
              className={`chat-context-chip ${includeFileContext ? "active" : ""}`}
              onClick={() => setIncludeFileContext((v) => !v)}
              title={
                includeFileContext
                  ? "Click to exclude current document from context"
                  : "Click to include current document as context"
              }
            >
              @ {currentFilePath.split("/").pop()}
            </button>
          )}
          {attachedFiles.map((f) => (
            <span key={f.path} className="chat-context-chip active attached">
              @ {f.name}
              <button
                className="chip-remove"
                onClick={() => removeAttached(f.path)}
                title="Remove"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Input area with file picker */}
      <div className="chat-input-wrapper">
        {filePicker && pickerFiles.length > 0 && (
          <div className="chat-file-picker">
            {pickerFiles.map((f, i) => (
              <div
                key={f.path}
                className={`chat-file-picker-item ${i === pickerIndex ? "active" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectPickerFile(f);
                }}
              >
                {f.name}
              </div>
            ))}
          </div>
        )}

        <div className="chat-input-area">
          <textarea
            ref={inputRef}
            className="chat-input"
            placeholder={
              isReady
                ? "Message… (@ to attach files)"
                : "Configure AI in Settings first"
            }
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            disabled={!isReady || streaming}
            rows={1}
          />
          <button
            className="chat-send-btn"
            onClick={handleSend}
            disabled={!isReady || streaming || !input.trim()}
            title="Send (Enter)"
          >
            ↑
          </button>
        </div>
      </div>
    </aside>
  );
}

function buildSystemPrompt(
  docContent: string,
  includeDoc: boolean,
  attached: { name: string; content: string }[]
): string {
  const base = `You are an AI writing assistant in Markflow, a Markdown editor.
Help the user write, edit, analyze, and improve their documents.
Always respond in the same language the user writes in.
When asked to rewrite or improve text, output only the revised text.`;

  let prompt = base;

  if (includeDoc && docContent) {
    prompt += `\n\nCurrent document:\n\`\`\`markdown\n${docContent.slice(0, 6000)}\n\`\`\``;
  }

  for (const f of attached) {
    prompt += `\n\n@${f.name}:\n\`\`\`markdown\n${f.content}\n\`\`\``;
  }

  return prompt;
}
