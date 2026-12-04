import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import { auth } from "../src/lib/auth";
import { hashPassword } from "../src/lib/password";
describe("email verification requirement", () => {
 beforeAll(async () => { await prisma.$connect(); });
 afterAll(async () => { await prisma.account.deleteMany({ where: { user: { email: "unverified@example.test" } } }); await prisma.user.deleteMany({ where: { email: "unverified@example.test" } }); await prisma.$disconnect(); });
 it("does not allow an unverified user to sign in", async () => {
  const email = "unverified@example.test"; const password = "A-very-secure-test-password-123";
  const user = await prisma.user.upsert({ where: { email }, update: { emailVerified: false }, create: { id: "unverified-user", name: "Unverified", email, emailVerified: false } });
  const passwordHash = await hashPassword(password);
  await prisma.account.upsert({ where: { providerId_accountId: { providerId: "credential", accountId: user.id } }, update: { password: passwordHash }, create: { id: "unverified-account", accountId: user.id, providerId: "credential", userId: user.id, password: passwordHash } });
  const response = await auth.handler(new Request("http://localhost:3000/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) }));
  expect(response.status).toBe(403);
 });
});