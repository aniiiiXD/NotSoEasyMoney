import { auth } from "@/auth";
import { createPayuHandlers } from "@/lib/payu";
import { withObservability } from "@/lib/observability";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let actor: string | null = null;
  const handlers = createPayuHandlers({ getUserId: async () => { actor = (await auth())?.user?.id ?? null; return actor; } });
  return withObservability("api.payments.payu.create", async () => ({ actor, response: await handlers.createOrder(request) }));
}
