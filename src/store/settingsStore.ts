import { create } from "zustand";
import { persist } from "zustand/middleware";

export type EditorTheme = "dark" | "light" | "sepia" | "high-contrast";
export type EditorMode = "wysiwyg" | "source";

interface Settings {
  claudeApiKey: string;
  ollamaUrl: string;
  ollamaModel: string;
  selectedModel: string;
  editorTheme: EditorTheme;
  vaultPath: string;
  sidebarWidth: number;
  chatWidth: number;
  fontSize: number;
  editorMode: EditorMode;
  outlineVisible: boolean;
  focusMode: boolean;
  recentFiles: string[];
  wordGoal: number;
  ghostTextEnabled: boolean;
  chatVisible: boolean;
  customCss: string;
  historyVisible: boolean;
}

interface SettingsStore extends Settings {
  setClaudeApiKey: (key: string) => void;
  setOllamaUrl: (url: string) => void;
  setOllamaModel: (model: string) => void;
  setSelectedModel: (model: string) => void;
  setEditorTheme: (theme: EditorTheme) => void;
  setVaultPath: (path: string) => void;
  setSidebarWidth: (w: number) => void;
  setChatWidth: (w: number) => void;
  setFontSize: (s: number) => void;
  setEditorMode: (m: EditorMode) => void;
  setOutlineVisible: (v: boolean) => void;
  setFocusMode: (v: boolean) => void;
  addRecentFile: (path: string) => void;
  setWordGoal: (n: number) => void;
  setGhostTextEnabled: (v: boolean) => void;
  setChatVisible: (v: boolean) => void;
  setCustomCss: (css: string) => void;
  setHistoryVisible: (v: boolean) => void;
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      claudeApiKey: "",
      ollamaUrl: "http://localhost:11434",
      ollamaModel: "llama3.2",
      selectedModel: "claude-sonnet-4-6",
      editorTheme: "dark",
      vaultPath: "",
      sidebarWidth: 240,
      chatWidth: 300,
      fontSize: 15,
      editorMode: "wysiwyg",
      outlineVisible: false,
      focusMode: false,
      recentFiles: [],
      wordGoal: 0,
      ghostTextEnabled: false,
      chatVisible: false,
      customCss: "",
      historyVisible: false,
      setClaudeApiKey: (key) => set({ claudeApiKey: key }),
      setOllamaUrl: (url) => set({ ollamaUrl: url }),
      setOllamaModel: (model) => set({ ollamaModel: model }),
      setSelectedModel: (model) => set({ selectedModel: model }),
      setEditorTheme: (editorTheme) => set({ editorTheme }),
      setVaultPath: (path) => set({ vaultPath: path }),
      setSidebarWidth: (sidebarWidth) => set({ sidebarWidth }),
      setChatWidth: (chatWidth) => set({ chatWidth }),
      setFontSize: (fontSize) => set({ fontSize }),
      setEditorMode: (editorMode) => set({ editorMode }),
      setOutlineVisible: (outlineVisible) => set({ outlineVisible }),
      setFocusMode: (focusMode) => set({ focusMode }),
      addRecentFile: (path) =>
        set((s) => ({
          recentFiles: [path, ...s.recentFiles.filter((p) => p !== path)].slice(0, 20),
        })),
      setWordGoal: (wordGoal) => set({ wordGoal }),
      setGhostTextEnabled: (ghostTextEnabled) => set({ ghostTextEnabled }),
      setChatVisible: (chatVisible) => set({ chatVisible }),
      setCustomCss: (customCss) => set({ customCss }),
      setHistoryVisible: (historyVisible) => set({ historyVisible }),
    }),
    { name: "markflow-settings" }
  )
);
