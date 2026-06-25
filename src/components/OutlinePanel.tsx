import { useMemo } from "react";
import { useFileStore } from "../store/fileStore";

interface Heading {
  level: number;
  text: string;
  lineIndex: number;
}

function parseHeadings(content: string): Heading[] {
  const lines = content.split("\n");
  const headings: Heading[] = [];
  let inCode = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("```")) { inCode = !inCode; continue; }
    if (inCode) continue;
    const m = line.match(/^(#{1,4})\s+(.+)/);
    if (m) headings.push({ level: m[1].length, text: m[2].trim(), lineIndex: i });
  }
  return headings;
}

interface OutlinePanelProps {
  visible: boolean;
}

export function OutlinePanel({ visible }: OutlinePanelProps) {
  const { currentContent, currentFilePath } = useFileStore();
  const headings = useMemo(() => parseHeadings(currentContent), [currentContent]);

  if (!visible || !currentFilePath) return null;

  function scrollTo(h: Heading) {
    // WYSIWYG mode: find rendered DOM heading by text content
    const els = document.querySelectorAll<HTMLElement>(
      ".milkdown h1,.milkdown h2,.milkdown h3,.milkdown h4"
    );
    for (const el of els) {
      if (el.textContent?.trim() === h.text) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
    // Source mode: calculate char offset from line index
    const ta = document.querySelector<HTMLTextAreaElement>(".source-editor");
    if (ta) {
      const lines = ta.value.split("\n");
      let charPos = 0;
      for (let i = 0; i < h.lineIndex && i < lines.length; i++) {
        charPos += lines[i].length + 1;
      }
      const ratio = ta.value.length > 0 ? charPos / ta.value.length : 0;
      ta.scrollTop = ratio * ta.scrollHeight;
    }
  }

  return (
    <aside className="outline-panel">
      <div className="outline-header">大纲</div>
      <div className="outline-body">
        {headings.length === 0 ? (
          <div className="outline-empty">暂无标题</div>
        ) : (
          headings.map((h, i) => (
            <button
              key={i}
              className="outline-item"
              style={{ paddingLeft: `${8 + (h.level - 1) * 12}px` }}
              onClick={() => scrollTo(h)}
              title={h.text}
            >
              <span className="outline-level">H{h.level}</span>
              <span className="outline-text">{h.text}</span>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
