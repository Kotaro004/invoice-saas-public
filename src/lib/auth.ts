import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/password";
import { sendEmail } from "@/lib/email";
import { createMembershipWithinTransaction } from "@/lib/billing/plan-service";

const secret = process.env.BETTER_AUTH_SECRET;
const demoMode = process.env.DEMO_MODE === "true";
if (process.env.NODE_ENV === "production" && (!secret || secret.length < 32)) throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters in production.");

export const auth = betterAuth({
  appName: "Invoice SaaS",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  secret: secret || "local-development-secret-change-before-deploy-00000000",
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  trustedOrigins: [process.env.BETTER_AUTH_URL ?? "http://localhost:3000"],
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: !demoMode,
    autoSignIn: false,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    password: { hash: hashPassword, verify: verifyPassword },
    sendResetPassword: async ({ user, url }) => sendEmail({
      to: user.email,
      subject: "Restablece tu contraseña de Invoice SaaS",
      text: `Abre este enlace para elegir una nueva contraseña: ${url}`,
    }),
    revokeSessionsOnPasswordReset: true,
  },
  emailVerification: {
    sendOnSignUp: !demoMode,
    autoSignInAfterVerification: false,
    expiresIn: 3600,
    sendVerificationEmail: async ({ user, url }) => sendEmail({
      to: user.email,
      subject: "Verifica tu correo de Invoice SaaS",
      text: `Confirma tu dirección de correo abriendo este enlace: ${url}`,
    }),
  },
  databaseHooks: {
    user: { create: { after: async (user) => {
      await prisma.$transaction(async (tx) => {
        const organization = await tx.organization.create({ data: { name: `Organización de ${user.name}` } });
        await createMembershipWithinTransaction(tx, { userId: user.id, organizationId: organization.id, role: "ADMIN" });
      });
    } } },
  },
  rateLimit: { enabled: true, window: 60, max: 10 },
});
