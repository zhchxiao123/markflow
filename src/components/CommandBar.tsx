import { useState, useEffect, useRef } from "react";
import { useAI } from "../hooks/useAI";
import { useFileStore } from "../store/fileStore";

const QUICK_COMMANDS = [
  { label: "Continue writing", prompt: "Continue writing from where the document ends. Match the style and tone." },
  { label: "Make it concise", prompt: "Rewrite the following text to be more concise without losing meaning:" },
  { label: "Fix grammar", prompt: "Fix any grammar, spelling, and punctuation issues in the following text:" },
  { label: "Convert to table", prompt: "Convert the following list or data into a Markdown table:" },
  { label: "Add summary", prompt: "Write a brief summary paragraph for the following text:" },
  { label: "Generate outline", prompt: "Based on the document, generate a detailed outline with headings and subheadings:" },
];

interface CommandBarProps {
  visible: boolean;
  selectedText: string;
  onClose: () => void;
  onInsert: (text: string) => void;
}

export function CommandBar({ visible, selectedText, onClose, onInsert }: CommandBarProps) {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { streamCompletion, isReady } = useAI();
  const { currentContent } = useFileStore();

  useEffect(() => {
    if (visible) {
      setInput("");
      setOutput("");
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [visible]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  async function runPrompt(promptText: string) {
    if (!isReady) {
      setOutput("⚠ Please set your API key in Settings first.");
      return;
    }
    setOutput("");
    setStreaming(true);
    try {
      const userPrompt = selectedText
        ? `${promptText}\n\n---\n${selectedText}`
        : promptText;

      const base = `You are an AI writing assistant embedded in Markflow, a Markdown editor.
You help users write, edit, and improve their documents.
Always respond in the same language the user writes in.
When editing text, output ONLY the revised text without explanation unless asked.`;
      const systemPrompt = currentContent
        ? `${base}\n\nThe user's current document:\n\`\`\`markdown\n${currentContent.slice(0, 8000)}\n\`\`\``
        : base;

      await streamCompletion({
        systemPrompt,
        history: [],
        userPrompt,
        onChunk: (chunk) => setOutput((prev) => prev + chunk),
      });
    } catch (e: any) {
      setOutput(`Error: ${e.message}`);
    } finally {
      setStreaming(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim()) return;
    await runPrompt(input.trim());
  }

  function handleInsert() {
    onInsert(output);
    onClose();
  }

  if (!visible) return null;

  return (
    <div className="command-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="command-bar">
        <div className="command-bar-header">
          <span>AI Command</span>
          {selectedText && (
            <span className="selected-hint">
              Using selected text ({selectedText.length} chars)
            </span>
          )}
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>

        <div className="quick-commands">
          {QUICK_COMMANDS.map((cmd) => (
            <button
              key={cmd.label}
              className="quick-cmd-btn"
              onClick={() => runPrompt(cmd.prompt)}
              disabled={streaming}
            >
              {cmd.label}
            </button>
          ))}
        </div>

        <form className="command-input-row" onSubmit={handleSubmit}>
          <input
            ref={inputRef}
            className="command-input"
            placeholder="Or type a custom instruction..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={streaming}
          />
          <button className="send-btn" type="submit" disabled={streaming || !input.trim()}>
            {streaming ? "..." : "→"}
          </button>
        </form>

        {output && (
          <div className="command-output">
            <pre className="output-text">{output}</pre>
            {!streaming && (
              <div className="output-actions">
                <button className="action-btn primary" onClick={handleInsert}>
                  Insert into document
                </button>
                <button className="action-btn" onClick={() => navigator.clipboard.writeText(output)}>
                  Copy
                </button>
                <button className="action-btn" onClick={() => setOutput("")}>
                  Clear
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
