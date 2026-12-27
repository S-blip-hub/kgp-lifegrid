// Minimal client for any OpenAI-compatible chat endpoint (Gemini, OpenAI, Groq or a local Ollama server).
// Settings come from LLM_BASE_URL, LLM_MODEL and LLM_API_KEY; the key is never written to disk.

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatModel {
  readonly name: string;
  chat(messages: ChatMessage[]): Promise<string>;
}

export function modelFromEnv(env: NodeJS.ProcessEnv = process.env): ChatModel | undefined {
  const base = env.LLM_BASE_URL;
  const name = env.LLM_MODEL;
  if (!base || !name) return undefined;
  const url = `${base.replace(/\/$/, "")}/chat/completions`;
  return {
    name,
    async chat(messages) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(env.LLM_API_KEY ? { Authorization: `Bearer ${env.LLM_API_KEY}` } : {}) },
        body: JSON.stringify({ model: name, messages, temperature: 0, response_format: { type: "json_object" } }),
        signal: AbortSignal.timeout(240_000),
      });
      if (!res.ok) throw new Error(`model server answered ${res.status}`);
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return body.choices?.[0]?.message?.content ?? "";
    },
  };
}
