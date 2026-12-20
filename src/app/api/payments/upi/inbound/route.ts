import { createUpiHandlers } from "@/lib/upi";
import { withObservability } from "@/lib/observability";

export const runtime = "nodejs";

// Bank credit alerts forwarded from the operator's phone. No browser session:
// the handler checks the shared secret in the X-Upi-Secret header.
export async function POST(request: Request) {
  const handlers = createUpiHandlers();
  return withObservability("api.payments.upi.inbound", async () => ({ actor: null, response: await handlers.inbound(request) }));
}
