import { createPaymentHandlers } from "@/lib/razorpay";
import { flowFinanceConfig, ffVerifyRedirect } from "@/lib/flowfinance";
import { auth } from "@/auth";

export const runtime = "nodejs";

// Browser return from Flow Finance. UX only: a verified redirect never grants
// credit by itself — we reconcile with Flow Finance server-to-server (the same
// signed status query the status endpoint uses) and then send the member on.
export async function GET(request: Request) {
  const cfg = flowFinanceConfig();
  const url = new URL(request.url);
  const signIn = () => Response.redirect(new URL("/sign-in", url.origin), 302);
  if (!cfg) return Response.redirect(new URL("/checkout", url.origin), 302);

  const verified = ffVerifyRedirect(cfg, url.searchParams);
  if (!verified) return Response.redirect(new URL("/checkout", url.origin), 302);

  const userId = (await auth())?.user?.id;
  if (!userId) return signIn();

  const handlers = createPaymentHandlers({ getUserId: async () => userId });
  const statusResponse = await handlers.checkStatus(new Request(`${url.origin}/api/payments/status`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  }));
  const data = await statusResponse.json().catch(() => ({}) as { access?: boolean });
  if (data.access) return Response.redirect(new URL("/discover", url.origin), 302);
  return Response.redirect(new URL("/checkout", url.origin), 302);
}
