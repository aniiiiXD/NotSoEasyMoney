import { auth } from "@/auth";
import { createHydeChat, hydeEnabled, HydeError } from "@/lib/hyde";
import { interviewStep, parseTurns } from "@/lib/interview";
import { isSameOrigin, readJsonWithLimit, RequestBodyTooLarge } from "@/lib/request";
import { withObservability } from "@/lib/observability";

export const runtime = "nodejs";
export const maxDuration = 60;

// Best-effort per-instance limiter so one member cannot run up the AI bill.
const hits = new Map<string, number[]>();
function allow(userId: string, now = Date.now()): boolean {
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 40) { hits.set(userId, recent); return false; }
  recent.push(now); hits.set(userId, recent);
  if (hits.size > 5000) for (const [key, times] of hits) if (!times.some((t) => now - t < 10 * 60_000)) hits.delete(key);
  return true;
}

export async function POST(request: Request) {
  return withObservability("api.interview", async () => {
    const userId = (await auth())?.user?.id;
    const reply = (body: unknown, status: number) => ({ actor: userId ?? null, response: Response.json(body, { status, headers: { "Cache-Control": "no-store" } }) });
    if (!userId) return reply({ error: "Sign in to continue." }, 401);
    if (!isSameOrigin(request)) return reply({ error: "Invalid request origin." }, 403);
    if (!hydeEnabled()) return reply({ error: "The AI chat isn't available right now. Please use the quiz." }, 503);
    if (!request.headers.get("content-type")?.includes("application/json")) return reply({ error: "Expected JSON." }, 415);
    if (!allow(userId)) return reply({ error: "Please slow down and try again in a few minutes." }, 429);
    try {
      const body = (await readJsonWithLimit(request, 32768)) as { messages?: unknown };
      const result = await interviewStep(parseTurns(body?.messages), createHydeChat());
      return reply(result, 200);
    } catch (error) {
      if (error instanceof RequestBodyTooLarge) return reply({ error: "Conversation is too long." }, 413);
      if (error instanceof TypeError || error instanceof SyntaxError) return reply({ error: error.message }, 400);
      if (error instanceof HydeError) return reply({ error: "The AI is busy. Please try again, or use the quiz." }, 502);
      return reply({ error: "Something went wrong. Please try again." }, 500);
    }
  });
}
