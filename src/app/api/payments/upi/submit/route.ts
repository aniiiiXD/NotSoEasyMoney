import { auth } from "@/auth";
import { createUpiHandlers } from "@/lib/upi";
import { withObservability } from "@/lib/observability";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let actor: string | null = null;
  const handlers = createUpiHandlers({ getUserId: async () => { actor = (await auth())?.user?.id ?? null; return actor; } });
  return withObservability("api.payments.upi.submit", async () => ({ actor, response: await handlers.submit(request) }));
}
