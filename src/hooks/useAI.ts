import { useSettingsStore } from "../store/settingsStore";

interface AIRequestOptions {
  systemPrompt?: string;
  userPrompt: string;
  context?: string;
  maxTokens?: number;
  onChunk?: (chunk: string) => void;
}

export function useAI() {
  const { claudeApiKey, selectedModel, ollamaUrl, ollamaModel } = useSettingsStore();

  const isOllama = !selectedModel.startsWith("claude");

  async function streamCompletion({ systemPrompt, userPrompt, context, maxTokens = 4096, onChunk }: AIRequestOptions): Promise<string> {
    const system = systemPrompt ?? buildSystemPrompt(context);

    if (isOllama) {
      return streamOllama({ system, userPrompt, maxTokens, onChunk });
    }
    return streamClaude({ system, userPrompt, maxTokens, onChunk });
  }

  async function streamClaude({ system, userPrompt, maxTokens, onChunk }: { system: string; userPrompt: string; maxTokens: number; onChunk?: (c: string) => void }): Promise<string> {
    if (!claudeApiKey) throw new Error("Claude API key is not set. Go to Settings to add your key.");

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
        messages: [{ role: "user", content: userPrompt }],
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Claude API error ${res.status}: ${err}`);
    }

    return readSSEStream(res, onChunk);
  }

  async function streamOllama({ system, userPrompt, maxTokens, onChunk }: { system: string; userPrompt: string; maxTokens: number; onChunk?: (c: string) => void }): Promise<string> {
    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: ollamaModel || "llama3.2",
        stream: true,
        options: { num_predict: maxTokens },
        messages: [
          { role: "system", content: system },
          { role: "user", content: userPrompt },
        ],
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

function buildSystemPrompt(context?: string): string {
  const base = `You are an AI writing assistant embedded in Markflow, a Markdown editor.
You help users write, edit, and improve their documents.
Always respond in the same language the user writes in.
When editing text, output ONLY the revised text without explanation unless asked.`;

  if (!context) return base;
  return `${base}\n\nThe user's current document:\n\`\`\`markdown\n${context.slice(0, 8000)}\n\`\`\``;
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
