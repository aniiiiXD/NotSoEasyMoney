import { createPayuHandlers } from "@/lib/payu";
import { withObservability } from "@/lib/observability";

export const runtime = "nodejs";

// Provider-originated: no browser session. The handler checks PayU's hash and
// then asks PayU's verify API for the real transaction state.
export async function POST(request: Request) {
  const handlers = createPayuHandlers();
  return withObservability("api.payments.payu.webhook", async () => ({ actor: null, response: await handlers.webhook(request) }));
}
