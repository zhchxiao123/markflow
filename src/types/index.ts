export interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
  children?: FileEntry[];
}

export interface AIModel {
  id: string;
  name: string;
  provider: "claude" | "ollama";
}

export const CLAUDE_MODELS: AIModel[] = [
  { id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", provider: "claude" },
  { id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5", provider: "claude" },
  { id: "claude-opus-4-8", name: "Claude Opus 4.8", provider: "claude" },
];

export interface AIMessage {
  role: "user" | "assistant";
  content: string;
}

export interface Settings {
  claudeApiKey: string;
  ollamaUrl: string;
  selectedModel: string;
  vaultPath: string;
}
