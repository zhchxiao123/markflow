import { useMemo } from "react";
import { marked } from "marked";

marked.use({ gfm: true });

interface MarkdownContentProps {
  content: string;
}

export function MarkdownContent({ content }: MarkdownContentProps) {
  const html = useMemo(
    () => (content ? (marked.parse(content, { async: false }) as string) : ""),
    [content]
  );

  return <div className="md-content" dangerouslySetInnerHTML={{ __html: html }} />;
}
