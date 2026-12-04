import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession, requestHeaders } = vi.hoisted(() => ({
  getSession: vi.fn(),
  requestHeaders: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: requestHeaders }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));

import { prisma } from "../src/lib/prisma";
import { POST as checkoutPOST } from "../src/app/api/billing/checkout/route";
import { POST as portalPOST } from "../src/app/api/billing/portal/route";

describe("Stripe billing route authorization", () => {
  const userId = "stripe-member-route-user";
  let organizationId = "";

  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    if (organizationId) await prisma.organization.deleteMany({ where: { id: organizationId } });
    await prisma.membership.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    const user = await prisma.user.create({
      data: { id: userId, name: "Billing member", email: "stripe-member-route@example.test" },
    });
    const organization = await prisma.organization.create({
      data: { name: `Stripe member route ${crypto.randomUUID()}` },
    });
    organizationId = organization.id;
    await prisma.membership.create({
      data: { userId: user.id, organizationId, role: "MEMBER" },
    });
    getSession.mockReset();
    requestHeaders.mockReset();
    getSession.mockResolvedValue({ user: { id: userId } });
    requestHeaders.mockResolvedValue(new Headers({ "x-organization-id": organizationId }));
  });
  afterAll(async () => {
    await prisma.membership.deleteMany({ where: { userId } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("returns 403 when a MEMBER tries to create a Pro Checkout session", async () => {
    const response = await checkoutPOST();
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: "Se requiere el rol de administrador." });
    await expect(prisma.subscription.findUnique({ where: { organizationId } })).resolves.toBeNull();
  });

  it("returns 403 when a MEMBER tries to open the Customer Portal", async () => {
    const response = await portalPOST();
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: "Se requiere el rol de administrador." });
  });
});
