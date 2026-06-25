import { useState, useRef, useEffect } from "react";
import { useAI } from "../hooks/useAI";
import { useFileStore } from "../store/fileStore";
import { useSettingsStore } from "../store/settingsStore";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface ChatSidebarProps {
  visible: boolean;
}

export function ChatSidebar({ visible }: ChatSidebarProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const { streamCompletion, isReady } = useAI();
  const { currentContent, currentFilePath } = useFileStore();
  const { selectedModel, ollamaModel } = useSettingsStore();
  const isOllama = !selectedModel.startsWith("claude");
  const activeModel = isOllama ? (ollamaModel || "llama3.2") : selectedModel;
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Reset chat when file changes
  useEffect(() => {
    setMessages([]);
  }, [currentFilePath]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (!visible) return null;

  async function handleSend() {
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");
    const userMsg: Message = { role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);
    setStreaming(true);

    let accumulated = "";
    setMessages((prev) => [...prev, { role: "assistant", content: "" }]);

    try {
      await streamCompletion({
        systemPrompt: buildSystemPrompt(currentContent, messages),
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

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleInsert(content: string) {
    window.dispatchEvent(new CustomEvent("markflow:insert", { detail: { text: content } }));
  }

  return (
    <aside className="chat-sidebar">
      <div className="chat-header">
        <span className="chat-title">✦ AI Chat</span>
        {isReady
          ? <span className="chat-hint">{activeModel}</span>
          : <span className="chat-hint">Set API key in ⚙ Settings</span>
        }
        {messages.length > 0 && (
          <button className="icon-btn" onClick={() => setMessages([])} title="Clear chat">⊘</button>
        )}
      </div>

      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>Ask anything about your document.</p>
            <div className="chat-suggestions">
              {["Summarize this document", "What are the key points?", "Improve the writing"].map((s) => (
                <button
                  key={s}
                  className="chat-suggest-btn"
                  onClick={() => { setInput(s); inputRef.current?.focus(); }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`chat-message ${m.role}`}>
            <div className="chat-bubble">{m.content || (streaming && i === messages.length - 1 ? "…" : "")}</div>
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

      <div className="chat-input-area">
        <textarea
          ref={inputRef}
          className="chat-input"
          placeholder={isReady ? "Ask about your document… (Enter to send)" : "Configure AI in Settings first"}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={!isReady || streaming}
          rows={2}
        />
        <button
          className="send-btn"
          onClick={handleSend}
          disabled={!isReady || streaming || !input.trim()}
          title="Send (Enter)"
        >
          ↑
        </button>
      </div>
    </aside>
  );
}

function buildSystemPrompt(docContent: string, history: Message[]): string {
  const historyText = history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  const base = `You are an AI writing assistant in Markflow, a Markdown editor.
Help the user write, edit, analyze, and improve their documents.
Always respond in the same language the user writes in.
When asked to rewrite or improve text, output only the revised text.${
    historyText ? `\n\nConversation so far:\n${historyText}` : ""
  }`;

  if (!docContent) return base;
  return `${base}\n\nCurrent document:\n\`\`\`markdown\n${docContent.slice(0, 6000)}\n\`\`\``;
}
