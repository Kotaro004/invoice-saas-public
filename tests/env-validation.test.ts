import { afterEach, describe, expect, it, vi } from "vitest";
import { validateRuntimeEnv } from "@/lib/env";

const validProductionEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://app:secret@localhost:5432/invoice_saas",
  REDIS_URL: "redis://localhost:6379",
  BETTER_AUTH_SECRET: "this-is-a-valid-secret-with-more-than-32-characters",
  BETTER_AUTH_URL: "https://invoice.example.test",
  NEXT_PUBLIC_APP_URL: "https://invoice.example.test",
  RESEND_API_KEY: "re_test_placeholder",
  EMAIL_FROM: "Invoice SaaS <no-reply@example.test>",
  STRIPE_SECRET_KEY: "sk_" + "test_placeholder",
  STRIPE_WEBHOOK_SECRET: "whsec_placeholder",
  STRIPE_PRO_PRICE_ID: "price_placeholder",
  R2_ACCOUNT_ID: "account",
  R2_ACCESS_KEY_ID: "access",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET: "invoice-pdfs",
};

describe("runtime environment validation", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts the complete production configuration", () => {
    for (const [key, value] of Object.entries(validProductionEnv)) vi.stubEnv(key, value);
    expect(validateRuntimeEnv().NODE_ENV).toBe("production");
  });

  it("rejects production without all R2 credentials", () => {
    for (const [key, value] of Object.entries(validProductionEnv)) vi.stubEnv(key, value);
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "");
    expect(() => validateRuntimeEnv()).toThrow(/INVALID_ENVIRONMENT/);
  });

  it("rejects live Stripe secret keys in every environment", () => {
    for (const [key, value] of Object.entries(validProductionEnv)) vi.stubEnv(key, value);
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_" + "live_not_allowed");
    expect(() => validateRuntimeEnv()).toThrow(/INVALID_ENVIRONMENT/);
  });

  it("rejects non-HTTPS public URLs in production", () => {
    for (const [key, value] of Object.entries(validProductionEnv)) vi.stubEnv(key, value);
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://invoice.example.test");
    expect(() => validateRuntimeEnv()).toThrow(/INVALID_ENVIRONMENT/);
  });
});
