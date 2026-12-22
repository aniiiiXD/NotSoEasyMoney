import { billingSettings } from "./billing-config.ts";
import { buyerOf } from "./member-gender.ts";
import { createPaymentStore } from "./payment-store.ts";

export async function discoveryAccess(userId: string) {
  const settings = billingSettings(process.env, await buyerOf(userId));
  const allowed = !settings.enabled || await createPaymentStore().hasAccess(userId, settings.mode);
  return { ...settings, allowed };
}

