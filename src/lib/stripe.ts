import Stripe from "stripe";

const API_VERSION = "2026-11-18.endive" as const;
let stripeClient: Stripe | undefined;

export function getStripe(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey || !secretKey.startsWith("sk_test_")) {
    throw new Error("STRIPE_TEST_KEY_REQUIRED");
  }
  stripeClient ??= new Stripe(secretKey, {
    apiVersion: API_VERSION,
    maxNetworkRetries: 2,
    appInfo: { name: "Invoice SaaS", version: "0.1.0" },
  });
  return stripeClient;
}

export function getBillingUrls() {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const base = new URL(baseUrl);
  if (base.protocol !== "https:" && base.hostname !== "localhost") {
    throw new Error("BILLING_APP_URL_MUST_USE_HTTPS");
  }
  return {
    success: `${base.origin}/dashboard/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel: new URL("/dashboard/billing?checkout=cancelled", base).toString(),
    portalReturn: new URL("/dashboard/billing", base).toString(),
  };
}
