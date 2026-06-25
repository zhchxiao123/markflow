import { callCommand } from "@milkdown/utils";
import { useInstance } from "@milkdown/react";
import {
  toggleStrongCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  wrapInHeadingCommand,
  wrapInBulletListCommand,
  wrapInOrderedListCommand,
  insertHrCommand,
} from "@milkdown/preset-commonmark";
import {
  toggleStrikethroughCommand,
  insertTableCommand,
} from "@milkdown/preset-gfm";

interface ToolbarButtonProps {
  label: string;
  title: string;
  onClick: () => void;
}

function Btn({ label, title, onClick }: ToolbarButtonProps) {
  return (
    <button className="toolbar-btn" title={title} onMouseDown={(e) => { e.preventDefault(); onClick(); }}>
      {label}
    </button>
  );
}

function Divider() {
  return <span className="toolbar-divider" />;
}

interface ToolbarProps {
  editorMode: "wysiwyg" | "source";
  onModeChange: (mode: "wysiwyg" | "source") => void;
}

export function Toolbar({ editorMode, onModeChange }: ToolbarProps) {
  const [loading, get] = useInstance();

  function run(command: any, payload?: any) {
    if (loading) return;
    get()?.action(callCommand(command, payload));
  }

  return (
    <div className="toolbar">
      {/* Formatting buttons — only meaningful in wysiwyg mode */}
      {editorMode === "wysiwyg" && (
        <>
          <Btn label="H1" title="Heading 1" onClick={() => run(wrapInHeadingCommand.key, 1)} />
          <Btn label="H2" title="Heading 2" onClick={() => run(wrapInHeadingCommand.key, 2)} />
          <Btn label="H3" title="Heading 3" onClick={() => run(wrapInHeadingCommand.key, 3)} />
          <Divider />
          <Btn label="B" title="Bold (⌘B)" onClick={() => run(toggleStrongCommand.key)} />
          <Btn label="I" title="Italic (⌘I)" onClick={() => run(toggleEmphasisCommand.key)} />
          <Btn label="S̶" title="Strikethrough" onClick={() => run(toggleStrikethroughCommand.key)} />
          <Btn label="`" title="Inline code" onClick={() => run(toggleInlineCodeCommand.key)} />
          <Divider />
          <Btn label="• —" title="Bullet list" onClick={() => run(wrapInBulletListCommand.key)} />
          <Btn label="1." title="Ordered list" onClick={() => run(wrapInOrderedListCommand.key)} />
          <Divider />
          <Btn label="⊟" title="Insert table" onClick={() => run(insertTableCommand.key)} />
          <Btn label="—" title="Horizontal rule" onClick={() => run(insertHrCommand.key)} />
        </>
      )}

      {/* Spacer pushes mode toggle to the right */}
      <div style={{ flex: 1 }} />

      {/* Preview / Source toggle — always visible */}
      <div className="toolbar-mode-toggle">
        <button
          className={`mode-btn ${editorMode === "wysiwyg" ? "active" : ""}`}
          onMouseDown={(e) => { e.preventDefault(); onModeChange("wysiwyg"); }}
          title="Preview (⌘\\)"
        >
          Preview
        </button>
        <button
          className={`mode-btn ${editorMode === "source" ? "active" : ""}`}
          onMouseDown={(e) => { e.preventDefault(); onModeChange("source"); }}
          title="Source (⌘\\)"
        >
          Source
        </button>
      </div>
    </div>
  );
}
