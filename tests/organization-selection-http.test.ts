import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));

import { prisma } from "../src/lib/prisma";
import { POST } from "../src/app/api/organizations/active/route";

describe("active organization selection HTTP", () => {
  const userId = "active-org-selection-user";
  let organizationId = "";
  let otherOrganizationId = "";

  beforeAll(async () => { await prisma.$connect(); });

  beforeEach(async () => {
    await prisma.membership.deleteMany({ where: { userId } });
    await prisma.organization.deleteMany({ where: { name: { in: ["Active org selection fixture", "Other org selection fixture"] } } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.user.create({ data: { id: userId, name: "Selection User", email: "active-org-selection@example.test" } });
    const [organization, other] = await Promise.all([
      prisma.organization.create({ data: { name: "Active org selection fixture" } }),
      prisma.organization.create({ data: { name: "Other org selection fixture" } }),
    ]);
    organizationId = organization.id;
    otherOrganizationId = other.id;
    await prisma.membership.create({ data: { userId, organizationId, role: "ADMIN" } });
    getSession.mockReset();
    getSession.mockResolvedValue({ user: { id: userId } });
  });

  afterAll(async () => {
    await prisma.membership.deleteMany({ where: { userId } });
    await prisma.organization.deleteMany({ where: { id: { in: [organizationId, otherOrganizationId] } } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("persists an organization only after verifying the user's membership", async () => {
    const response = await POST(new Request("http://localhost/api/organizations/active", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ organizationId }),
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true, organizationId });
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("invoice_saas_active_organization=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    expect(cookie).toContain("Path=/");
  });

  it("rejects organizations where the authenticated user has no membership", async () => {
    const response = await POST(new Request("http://localhost/api/organizations/active", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ organizationId: otherOrganizationId }),
    }));
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "No perteneces a esta organización." });
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("rejects unauthenticated organization changes", async () => {
    getSession.mockResolvedValueOnce(null);
    const response = await POST(new Request("http://localhost/api/organizations/active", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ organizationId }),
    }));
    expect(response.status).toBe(401);
  });

  it("validates the request payload", async () => {
    const response = await POST(new Request("http://localhost/api/organizations/active", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ organizationId, role: "ADMIN" }),
    }));
    expect(response.status).toBe(400);
  });
});
