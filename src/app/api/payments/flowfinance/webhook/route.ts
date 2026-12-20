import { createPaymentHandlers } from "@/lib/razorpay";
import { withObservability } from "@/lib/observability";

export const runtime = "nodejs";

// Provider-originated (Flow Finance): no browser session, no actor. HMAC
// verification over the exact raw body happens inside the handler.
export async function POST(request: Request) {
  const handlers = createPaymentHandlers();
  return withObservability("api.payments.flowfinance_webhook", async () => {
    const response = await handlers.flowfinanceWebhook(request);
    return { actor: null, response };
  });
}
