import { createPayuHandlers } from "@/lib/payu";
import { withObservability } from "@/lib/observability";

export const runtime = "nodejs";

// PayU sends the browser back here with a signed POST. There is no session
// cookie on this cross-site request, so the handler trusts only PayU's
// signature plus a server-to-server check, then redirects to /checkout.
export async function POST(request: Request) {
  const handlers = createPayuHandlers();
  return withObservability("api.payments.payu.return", async () => ({ actor: null, response: await handlers.browserReturn(request) }));
}

export function GET(request: Request) {
  return Response.redirect(new URL("/checkout?payment=pending", process.env.APP_URL || request.url), 303);
}
