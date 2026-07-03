import { useSettingsStore } from "../store/settingsStore";

interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}

interface AIRequestOptions {
  systemPrompt: string;
  history: HistoryMessage[];
  userPrompt: string;
  maxTokens?: number;
  onChunk?: (chunk: string) => void;
}

export function useAI() {
  const { claudeApiKey, selectedModel, ollamaUrl, ollamaModel } = useSettingsStore();

  const isOllama = !selectedModel.startsWith("claude");

  async function streamCompletion({
    systemPrompt,
    history,
    userPrompt,
    maxTokens = 4096,
    onChunk,
  }: AIRequestOptions): Promise<string> {
    if (isOllama) {
      return streamOllama({ system: systemPrompt, history, userPrompt, maxTokens, onChunk });
    }
    return streamClaude({ system: systemPrompt, history, userPrompt, maxTokens, onChunk });
  }

  async function streamClaude({
    system,
    history,
    userPrompt,
    maxTokens,
    onChunk,
  }: {
    system: string;
    history: HistoryMessage[];
    userPrompt: string;
    maxTokens: number;
    onChunk?: (c: string) => void;
  }): Promise<string> {
    if (!claudeApiKey)
      throw new Error("Claude API key is not set. Go to Settings to add your key.");

    const messages = [
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: userPrompt },
    ];

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": claudeApiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: selectedModel,
        max_tokens: maxTokens,
        stream: true,
        system,
        messages,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Claude API error ${res.status}: ${err}`);
    }

    return readSSEStream(res, onChunk);
  }

  async function streamOllama({
    system,
    history,
    userPrompt,
    maxTokens,
    onChunk,
  }: {
    system: string;
    history: HistoryMessage[];
    userPrompt: string;
    maxTokens: number;
    onChunk?: (c: string) => void;
  }): Promise<string> {
    const messages = [
      { role: "system", content: system },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: userPrompt },
    ];

    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: ollamaModel || "llama3.2",
        stream: true,
        options: { num_predict: maxTokens },
        messages,
      }),
    });

    if (!res.ok) throw new Error(`Ollama error ${res.status}`);

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let full = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = decoder.decode(value).split("\n").filter(Boolean);
      for (const line of lines) {
        try {
          const json = JSON.parse(line);
          const chunk = json.message?.content ?? "";
          if (chunk) {
            full += chunk;
            onChunk?.(chunk);
          }
        } catch {}
      }
    }
    return full;
  }

  return { streamCompletion, isReady: isOllama || !!claudeApiKey };
}

async function readSSEStream(res: Response, onChunk?: (c: string) => void): Promise<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let full = "";
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const json = JSON.parse(data);
        const chunk = json.delta?.text ?? "";
        if (chunk) {
          full += chunk;
          onChunk?.(chunk);
        }
      } catch {}
    }
  }
  return full;
}
