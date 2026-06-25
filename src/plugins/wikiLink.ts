import { visit } from "unist-util-visit";
import type { Root, Text, PhrasingContent } from "mdast";

// Remark plugin exported with the name Editor.tsx imports
export function remarkWikiLinksPlugin() {
  return (tree: Root) => {
    visit(tree, "text", (node: Text, index: number | undefined, parent) => {
      if (index === undefined || !parent) return;

      const regex = /\[\[([^\]]+)\]\]/g;
      let match: RegExpExecArray | null;
      const parts: PhrasingContent[] = [];
      let lastIndex = 0;
      let hasMatch = false;

      while ((match = regex.exec(node.value)) !== null) {
        hasMatch = true;
        if (match.index > lastIndex) {
          parts.push({ type: "text", value: node.value.slice(lastIndex, match.index) });
        }
        const target = match[1].trim();
        parts.push({
          type: "link",
          url: `wiki:${encodeURIComponent(target)}`,
          title: target,
          children: [{ type: "text", value: `[[${target}]]` }],
        } as PhrasingContent);
        lastIndex = regex.lastIndex;
      }

      if (!hasMatch) return;
      if (lastIndex < node.value.length) {
        parts.push({ type: "text", value: node.value.slice(lastIndex) });
      }
      (parent.children as PhrasingContent[]).splice(index, 1, ...parts);
    });
  };
}
