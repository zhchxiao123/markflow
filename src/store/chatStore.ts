import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { appDataDir, join } from "@tauri-apps/api/path";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  filePath?: string;
  messages: ChatMessage[];
}

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function makeTitle(messages: ChatMessage[]): string {
  const first = messages.find((m) => m.role === "user");
  if (!first) return "New Chat";
  const t = first.content.trim().replace(/\n+/g, " ");
  return t.length > 50 ? t.slice(0, 50) + "…" : t;
}

export function formatDateLabel(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

async function getSessionsFilePath(): Promise<string> {
  const dir = await appDataDir();
  return join(dir, "chat_sessions.json");
}

async function loadFromFile(): Promise<ChatSession[]> {
  try {
    const path = await getSessionsFilePath();
    const content = await invoke<string>("read_file", { path });
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveToFile(sessions: ChatSession[]): Promise<void> {
  try {
    const path = await getSessionsFilePath();
    await invoke("write_file", { path, content: JSON.stringify(sessions, null, 2) });
  } catch (e) {
    console.error("Failed to save chat sessions:", e);
  }
}

interface ChatStore {
  sessions: ChatSession[];
  currentSessionId: string | null;
  initialized: boolean;
  init: () => Promise<void>;
  upsertSession: (messages: ChatMessage[], filePath?: string) => void;
  loadSession: (id: string) => ChatSession | undefined;
  deleteSession: (id: string) => void;
  newSession: () => void;
}

export const useChatStore = create<ChatStore>()((set, get) => ({
  sessions: [],
  currentSessionId: null,
  initialized: false,

  init: async () => {
    if (get().initialized) return;
    const sessions = await loadFromFile();
    set({ sessions, initialized: true });
  },

  upsertSession: (messages, filePath) => {
    const { currentSessionId, sessions } = get();
    const now = Date.now();
    const title = makeTitle(messages);
    let newSessions: ChatSession[];

    if (currentSessionId) {
      newSessions = sessions.map((s) =>
        s.id === currentSessionId
          ? { ...s, messages, updatedAt: now, title, filePath: filePath ?? s.filePath }
          : s
      );
      set({ sessions: newSessions });
    } else {
      const id = genId();
      newSessions = [
        { id, title, createdAt: now, updatedAt: now, filePath, messages },
        ...sessions,
      ].slice(0, 100);
      set({ currentSessionId: id, sessions: newSessions });
    }

    saveToFile(newSessions);
  },

  loadSession: (id) => {
    const session = get().sessions.find((s) => s.id === id);
    if (session) set({ currentSessionId: id });
    return session;
  },

  deleteSession: (id) => {
    const newSessions = get().sessions.filter((s) => s.id !== id);
    set({
      sessions: newSessions,
      currentSessionId: get().currentSessionId === id ? null : get().currentSessionId,
    });
    saveToFile(newSessions);
  },

  newSession: () => set({ currentSessionId: null }),
}));
