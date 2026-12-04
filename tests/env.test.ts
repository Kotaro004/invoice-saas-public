import { afterEach, describe, expect, it } from "vitest";
import { validateRuntimeEnv } from "@/lib/env";
import { getBillingUrls } from "@/lib/stripe";

const original = { ...process.env };
afterEach(() => { process.env = { ...original }; });

describe("runtime environment validation", () => {

  it("returns the actual dashboard billing route for Checkout and portal redirects", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://invoice.example.test";
    expect(getBillingUrls()).toEqual({
      success: "https://invoice.example.test/dashboard/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}",
      cancel: "https://invoice.example.test/dashboard/billing?checkout=cancelled",
      portalReturn: "https://invoice.example.test/dashboard/billing",
    });
  });



  it("rejects the public example authentication secret", () => {
    Object.assign(process.env, {
      NODE_ENV: "test",
      DEMO_MODE: "false",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/app",
      REDIS_URL: "redis://localhost:6379",
      BETTER_AUTH_SECRET: "replace-with-a-random-secret-of-at-least-32-characters",
      BETTER_AUTH_URL: "http://localhost:3000",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    });
    expect(() => validateRuntimeEnv()).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("allows local development when all optional R2 settings are empty", () => {
    Object.assign(process.env, {
      NODE_ENV: "test",
      DEMO_MODE: "false",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/app",
      REDIS_URL: "redis://localhost:6379",
      BETTER_AUTH_SECRET: "a".repeat(40),
      BETTER_AUTH_URL: "http://localhost:3000",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      R2_ACCOUNT_ID: "",
      R2_ACCESS_KEY_ID: "",
      R2_SECRET_ACCESS_KEY: "",
      R2_BUCKET: "",
    });
    process.env.RESEND_API_KEY = "";
    process.env.EMAIL_FROM = "";
    expect(validateRuntimeEnv()).toMatchObject({ R2_ACCOUNT_ID: "", R2_BUCKET: "", RESEND_API_KEY: "", EMAIL_FROM: "" });
  });

  it("reports invalid variable names without including their values", () => {
    process.env.DATABASE_URL = "not-a-url-private-value";
    delete process.env.BETTER_AUTH_SECRET;
    expect(() => validateRuntimeEnv()).toThrow(/DATABASE_URL/);
    try { validateRuntimeEnv(); } catch (error) {
      expect(String(error)).not.toContain("not-a-url-private-value");
    }
  });


  it("rejects DEMO_MODE values other than the exact true or false literals", () => {
    Object.assign(process.env, {
      NODE_ENV: "test",
      DEMO_MODE: "yes",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/app",
      REDIS_URL: "redis://localhost:6379",
      BETTER_AUTH_SECRET: "a".repeat(40),
      BETTER_AUTH_URL: "http://localhost:3000",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    });
    expect(() => validateRuntimeEnv()).toThrow(/DEMO_MODE/);
  });

  it("allows a production public demo without email or a webhook secret", () => {
    Object.assign(process.env, {
      NODE_ENV: "production",
      DEMO_MODE: "true",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/app",
      REDIS_URL: "redis://localhost:6379",
      BETTER_AUTH_SECRET: "a".repeat(40),
      BETTER_AUTH_URL: "https://example.test",
      NEXT_PUBLIC_APP_URL: "https://example.test",
      STRIPE_SECRET_KEY: "sk_test_demo",
      STRIPE_PRO_PRICE_ID: "price_demo",
      R2_ACCOUNT_ID: "account",
      R2_ACCESS_KEY_ID: "access",
      R2_SECRET_ACCESS_KEY: "secret",
      R2_BUCKET: "pdfs",
    });
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.STRIPE_WEBHOOK_SECRET;

    expect(validateRuntimeEnv().DEMO_MODE).toBe(true);
  });

  it("still rejects live Stripe keys in demo mode", () => {
    Object.assign(process.env, {
      NODE_ENV: "production",
      DEMO_MODE: "true",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/app",
      REDIS_URL: "redis://localhost:6379",
      BETTER_AUTH_SECRET: "a".repeat(40),
      BETTER_AUTH_URL: "https://example.test",
      NEXT_PUBLIC_APP_URL: "https://example.test",
      STRIPE_SECRET_KEY: "sk_live_do_not_use",
      STRIPE_PRO_PRICE_ID: "price_demo",
      R2_ACCOUNT_ID: "account",
      R2_ACCESS_KEY_ID: "access",
      R2_SECRET_ACCESS_KEY: "secret",
      R2_BUCKET: "pdfs",
    });
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    expect(() => validateRuntimeEnv()).toThrow(/STRIPE_SECRET_KEY/);
  });


  it("rejects the example Resend key in production outside demo mode", () => {
    Object.assign(process.env, {
      NODE_ENV: "production",
      DEMO_MODE: "false",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/app",
      REDIS_URL: "redis://localhost:6379",
      BETTER_AUTH_SECRET: "a".repeat(40),
      BETTER_AUTH_URL: "https://example.test",
      NEXT_PUBLIC_APP_URL: "https://example.test",
      RESEND_API_KEY: "re_replace_me",
      EMAIL_FROM: "Invoice SaaS <no-reply@example.test>",
      STRIPE_SECRET_KEY: "sk_test_demo",
      STRIPE_WEBHOOK_SECRET: "whsec_test",
      STRIPE_PRO_PRICE_ID: "price_demo",
      R2_ACCOUNT_ID: "account",
      R2_ACCESS_KEY_ID: "access",
      R2_SECRET_ACCESS_KEY: "secret",
      R2_BUCKET: "pdfs",
    });
    expect(() => validateRuntimeEnv()).toThrow(/RESEND_API_KEY/);
  });

  it("requires email credentials outside demo mode", () => {
    Object.assign(process.env, {
      NODE_ENV: "production",
      DEMO_MODE: "false",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/app",
      REDIS_URL: "redis://localhost:6379",
      BETTER_AUTH_SECRET: "a".repeat(40),
      BETTER_AUTH_URL: "https://example.test",
      NEXT_PUBLIC_APP_URL: "https://example.test",
      STRIPE_SECRET_KEY: "sk_test_demo",
      STRIPE_WEBHOOK_SECRET: "whsec_test",
      STRIPE_PRO_PRICE_ID: "price_demo",
      R2_ACCOUNT_ID: "account",
      R2_ACCESS_KEY_ID: "access",
      R2_SECRET_ACCESS_KEY: "secret",
      R2_BUCKET: "pdfs",
    });
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    expect(() => validateRuntimeEnv()).toThrow(/RESEND_API_KEY/);
  });
});
