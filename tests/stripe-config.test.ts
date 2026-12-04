import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

describe("Stripe configuration", () => {
  it("builds fixed same-origin billing return URLs and preserves the Checkout placeholder", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
    const { getBillingUrls } = await import("../src/lib/stripe");
    expect(getBillingUrls()).toEqual({
      success: "https://app.example.test/dashboard/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}",
      cancel: "https://app.example.test/dashboard/billing?checkout=cancelled",
      portalReturn: "https://app.example.test/dashboard/billing",
    });
  });

  it("rejects live Stripe credentials during this test-only phase", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", ""sk_" + "live_never-use-live"");
    const { getStripe } = await import("../src/lib/stripe");
    expect(() => getStripe()).toThrow("STRIPE_TEST_KEY_REQUIRED");
  });

  it("rejects non-HTTPS public app URLs outside localhost", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://app.example.test");
    const { getBillingUrls } = await import("../src/lib/stripe");
    expect(() => getBillingUrls()).toThrow("BILLING_APP_URL_MUST_USE_HTTPS");
  });
});
