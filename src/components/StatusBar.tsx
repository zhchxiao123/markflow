import { useMemo } from "react";
import { useSettingsStore, type EditorMode } from "../store/settingsStore";

interface StatusBarProps {
  content: string;
  mode: EditorMode;
}

export function StatusBar({ content, mode }: StatusBarProps) {
  const { wordGoal } = useSettingsStore();

  const stats = useMemo(() => {
    const stripped = content.replace(/```[\s\S]*?```/g, "").replace(/`[^`]+`/g, "").trim();
    const words = stripped ? stripped.split(/\s+/).length : 0;
    const lines = content ? content.split("\n").length : 0;
    const readMin = Math.max(1, Math.ceil(words / 200));
    return { words, chars: content.length, lines, readMin };
  }, [content]);

  const goalPct = wordGoal > 0 ? Math.min(100, Math.round((stats.words / wordGoal) * 100)) : 0;

  return (
    <div className="status-bar">
      <span className={`status-mode ${mode}`}>{mode === "wysiwyg" ? "Preview" : "Source"}</span>
      <span className="status-sep">·</span>
      <span>{stats.words} words</span>
      {wordGoal > 0 && (
        <>
          <span className="status-sep">/</span>
          <span className="word-goal-label">{wordGoal}</span>
          <span className="word-goal-bar">
            <span className="word-goal-fill" style={{ width: `${goalPct}%` }} />
          </span>
          <span className="word-goal-pct">{goalPct}%</span>
        </>
      )}
      <span className="status-sep">·</span>
      <span>{stats.chars} chars</span>
      <span className="status-sep">·</span>
      <span>{stats.lines} lines</span>
      <span className="status-sep">·</span>
      <span>{stats.readMin} min read</span>
    </div>
  );
}
