import { create } from "zustand";
import type { FileEntry } from "../types";

export interface TabState {
  path: string;
  content: string;
  savedContent: string;
  isDirty: boolean;
}

interface FileStore {
  tabs: TabState[];
  vaultEntries: FileEntry[];

  // Flat aliases for the active tab — kept for backwards compatibility
  currentFilePath: string | null;
  currentContent: string;
  savedContent: string;
  isDirty: boolean;

  setVaultEntries: (entries: FileEntry[]) => void;
  openFile: (path: string, content: string) => void;
  closeTab: (path: string) => void;
  setActiveTab: (path: string) => void;
  updateContent: (content: string) => void;
  markSaved: () => void;
}

function syncFromTab(tab: TabState) {
  return {
    currentFilePath: tab.path,
    currentContent: tab.content,
    savedContent: tab.savedContent,
    isDirty: tab.isDirty,
  };
}

const EMPTY = {
  currentFilePath: null as string | null,
  currentContent: "",
  savedContent: "",
  isDirty: false,
};

export const useFileStore = create<FileStore>((set) => ({
  tabs: [],
  vaultEntries: [],
  ...EMPTY,

  setVaultEntries: (entries) => set({ vaultEntries: entries }),

  openFile: (path, content) =>
    set((state) => {
      const existing = state.tabs.find((t) => t.path === path);
      if (existing) {
        // Already open — just switch to it
        return syncFromTab(existing);
      }
      const newTab: TabState = { path, content, savedContent: content, isDirty: false };
      return {
        tabs: [...state.tabs, newTab],
        ...syncFromTab(newTab),
      };
    }),

  closeTab: (path) =>
    set((state) => {
      const idx = state.tabs.findIndex((t) => t.path === path);
      if (idx === -1) return {};
      const tabs = state.tabs.filter((t) => t.path !== path);
      if (tabs.length === 0) return { tabs, ...EMPTY };
      // If closing the active tab, pick the nearest remaining tab
      if (state.currentFilePath === path) {
        const next = tabs[Math.max(0, idx - 1)];
        return { tabs, ...syncFromTab(next) };
      }
      return { tabs };
    }),

  setActiveTab: (path) =>
    set((state) => {
      const tab = state.tabs.find((t) => t.path === path);
      if (!tab) return {};
      return syncFromTab(tab);
    }),

  updateContent: (content) =>
    set((state) => {
      if (!state.currentFilePath) return {};
      const path = state.currentFilePath;
      const tabs = state.tabs.map((t) =>
        t.path === path
          ? { ...t, content, isDirty: content !== t.savedContent }
          : t
      );
      const active = tabs.find((t) => t.path === path)!;
      return { tabs, currentContent: content, isDirty: active.isDirty };
    }),

  markSaved: () =>
    set((state) => {
      if (!state.currentFilePath) return {};
      const path = state.currentFilePath;
      const saved = state.currentContent;
      const tabs = state.tabs.map((t) =>
        t.path === path ? { ...t, savedContent: saved, isDirty: false } : t
      );
      return { tabs, savedContent: saved, isDirty: false };
    }),
}));
