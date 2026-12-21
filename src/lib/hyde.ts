/** Minimal server-side client for Hyde Inference (OpenAI-compatible). The key never leaves the server. */
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export class HydeError extends Error {}

type Env = Record<string, string | undefined>;

export function hydeEnabled(env: Env = process.env): boolean {
  return Boolean(env.HYDE_INFERENCE_API_KEY?.trim());
}

export type HydeChat = (messages: ChatMessage[], options?: { temperature?: number; maxTokens?: number }) => Promise<string>;

export function createHydeChat(env: Env = process.env, fetchImpl: typeof fetch = fetch): HydeChat {
  return async (messages, options = {}) => {
    const key = env.HYDE_INFERENCE_API_KEY?.trim();
    if (!key) throw new HydeError("AI is not configured.");
    const base = (env.HYDE_INFERENCE_BASE_URL?.trim() || "https://inference.hyde.tech/v1").replace(/\/+$/, "");
    let response: Response;
    try {
      response = await fetchImpl(`${base}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: env.HYDE_INFERENCE_MODEL?.trim() || "hyde/glm-5.3-flash",
          messages,
          temperature: options.temperature ?? 0.7,
          max_tokens: options.maxTokens ?? 600,
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new HydeError("The AI took too long to answer.");
    }
    if (!response.ok) throw new HydeError(`AI request failed (${response.status}).`);
    const data = (await response.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null;
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) throw new HydeError("The AI sent an empty answer.");
    return text.trim();
  };
}
