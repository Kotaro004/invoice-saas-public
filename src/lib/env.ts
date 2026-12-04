import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DEMO_MODE: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32).refine((value) => value !== "replace-with-a-random-secret-of-at-least-32-characters", { message: "replace the example secret with a unique random value" }),
  BETTER_AUTH_URL: z.string().url(),
  NEXT_PUBLIC_APP_URL: z.string().url(),
  RESEND_API_KEY: z.string().min(1).optional().or(z.literal("")),
  EMAIL_FROM: z.string().min(3).optional().or(z.literal("")),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRO_PRICE_ID: z.string().optional(),
  PDF_STORAGE_DIR: z.string().optional(),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_ENDPOINT: z.string().url().optional(),
}).superRefine((value, ctx) => {
  const r2 = [value.R2_ACCOUNT_ID, value.R2_ACCESS_KEY_ID, value.R2_SECRET_ACCESS_KEY, value.R2_BUCKET];
  const configured = r2.filter(Boolean).length;
  if (configured !== 0 && configured !== 4) {
    ctx.addIssue({ code: "custom", path: ["R2"], message: "configure all four R2 settings or none" });
  }
  if (value.STRIPE_SECRET_KEY && !value.STRIPE_SECRET_KEY.startsWith("sk_test_")) {
    ctx.addIssue({ code: "custom", path: ["STRIPE_SECRET_KEY"], message: "only Stripe test keys are permitted" });
  }
  if (value.NODE_ENV === "production" && !value.DEMO_MODE && (!value.RESEND_API_KEY || !value.EMAIL_FROM)) {
    ctx.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "Resend API key and sender are required outside demo mode" });
  }
  if (value.NODE_ENV === "production") {
    if (configured !== 4) ctx.addIssue({ code: "custom", path: ["R2"], message: "production requires remote R2 storage" });
    if (!value.DEMO_MODE && value.RESEND_API_KEY === "re_replace_me") ctx.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "replace the example Resend key with a real provider key" });
    if (!value.STRIPE_SECRET_KEY?.startsWith("sk_test_")) ctx.addIssue({ code: "custom", path: ["STRIPE_SECRET_KEY"], message: "test-mode Stripe key required" });
    if (!value.DEMO_MODE && !value.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_")) {
      ctx.addIssue({ code: "custom", path: ["STRIPE_WEBHOOK_SECRET"], message: "Stripe webhook test secret required" });
    }
    if (!value.STRIPE_PRO_PRICE_ID?.startsWith("price_")) ctx.addIssue({ code: "custom", path: ["STRIPE_PRO_PRICE_ID"], message: "Stripe test price required" });
    if (value.NEXT_PUBLIC_APP_URL.startsWith("http://") && !value.NEXT_PUBLIC_APP_URL.startsWith("http://localhost")) {
      ctx.addIssue({ code: "custom", path: ["NEXT_PUBLIC_APP_URL"], message: "production URL must use HTTPS outside localhost" });
    }
  }
});

export function validateRuntimeEnv() {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".") || "environment"))].join(", ");
    throw new Error(`INVALID_ENVIRONMENT: check required settings: ${names}`);
  }
  return parsed.data;
}
