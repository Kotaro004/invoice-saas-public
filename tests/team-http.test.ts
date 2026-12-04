import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession, requestHeaders } = vi.hoisted(() => ({ getSession: vi.fn(), requestHeaders: vi.fn() }));
vi.mock("next/headers", () => ({ headers: requestHeaders }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));

import { prisma } from "../src/lib/prisma";
import { GET, POST, PATCH, DELETE } from "../src/app/api/members/route";

describe("team management HTTP authorization and limits", () => {
  const adminId = "team-http-admin";
  const memberId = "team-http-member";
  const thirdId = "team-http-third";
  let organizationId = "";

  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    await prisma.membership.deleteMany({ where: { userId: { in: [adminId, memberId, thirdId] } } });
    const previous = await prisma.organization.findMany({ where: { name: "Team HTTP test organization" }, select: { id: true } });
    await prisma.membership.deleteMany({ where: { organizationId: { in: previous.map(x => x.id) } } });
    await prisma.organization.deleteMany({ where: { id: { in: previous.map(x => x.id) } } });
    await prisma.user.deleteMany({ where: { id: { in: [adminId, memberId, thirdId] } } });
    await prisma.user.createMany({ data: [
      { id: adminId, name: "Team Admin", email: "team-admin@example.test" },
      { id: memberId, name: "Team Member", email: "team-member@example.test" },
      { id: thirdId, name: "Team Third", email: "team-third@example.test" },
    ] });
    const organization = await prisma.organization.create({ data: { name: "Team HTTP test organization" } });
    organizationId = organization.id;
    await prisma.membership.create({ data: { userId: adminId, organizationId, role: "ADMIN" } });
    getSession.mockReset(); requestHeaders.mockReset();
    getSession.mockResolvedValue({ user: { id: adminId } });
    requestHeaders.mockResolvedValue(new Headers({ "x-organization-id": organizationId }));
  });

  afterAll(async () => {
    await prisma.membership.deleteMany({ where: { userId: { in: [adminId, memberId, thirdId] } } });
    if (organizationId) await prisma.organization.deleteMany({ where: { id: organizationId } });
    await prisma.user.deleteMany({ where: { id: { in: [adminId, memberId, thirdId] } } });
    await prisma.$disconnect();
  });

  it("lists only the active organization's members and its effective plan limit", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ plan: "FREE", memberLimit: 1, members: [{ userId: adminId, role: "ADMIN" }] });
  });

  it("adds an existing account as MEMBER and rejects duplicates", async () => {
    const proPriceId = process.env.STRIPE_PRO_PRICE_ID ?? "price_ci_placeholder";
    await prisma.subscription.upsert({ where: { organizationId }, create: { organizationId, stripeStatus: "active", stripePriceId: proPriceId }, update: { stripeStatus: "active", stripePriceId: proPriceId } });
    const request = () => POST(new Request("http://localhost/api/members", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "team-member@example.test" }) }));
    const first = await request();
    expect(first.status).toBe(201);
    await expect(prisma.membership.findUnique({ where: { userId_organizationId: { userId: memberId, organizationId } } })).resolves.toMatchObject({ role: "MEMBER" });
    expect((await request()).status).toBe(409);
  });

  it("enforces the Free member limit in the server transaction", async () => {
    await prisma.subscription.upsert({ where: { organizationId }, create: { organizationId, stripeStatus: "none" }, update: { stripeStatus: "none" } });
    const response = await POST(new Request("http://localhost/api/members", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "team-member@example.test" }) }));
    expect(response.status).toBe(409);
    await expect(prisma.membership.count({ where: { organizationId } })).resolves.toBe(1);
  });

  it("prevents removing or demoting the last administrator", async () => {
    const demote = await PATCH(new Request("http://localhost/api/members", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: adminId, role: "MEMBER" }) }));
    expect(demote.status).toBe(409);
    const remove = await DELETE(new Request(`http://localhost/api/members?userId=${adminId}`, { method: "DELETE" }));
    expect(remove.status).toBe(409);
    await expect(prisma.membership.findUnique({ where: { userId_organizationId: { userId: adminId, organizationId } } })).resolves.toMatchObject({ role: "ADMIN" });
  });

  it("denies team administration to MEMBER", async () => {
    await prisma.membership.create({ data: { userId: memberId, organizationId, role: "MEMBER" } });
    getSession.mockResolvedValue({ user: { id: memberId } });
    expect((await GET()).status).toBe(403);
    expect((await POST(new Request("http://localhost/api/members", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "team-third@example.test" }) }))).status).toBe(403);
  });
});
