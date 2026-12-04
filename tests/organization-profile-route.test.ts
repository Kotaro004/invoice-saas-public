import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession, requestHeaders } = vi.hoisted(() => ({
  getSession: vi.fn(),
  requestHeaders: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: requestHeaders }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));

import { prisma } from "../src/lib/prisma";
import { PATCH } from "../src/app/api/organization/route";

describe("Organization profile route authorization", () => {
  const userId = "organization-profile-route-user";
  let organizationId = "";

  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    if (organizationId) await prisma.organization.deleteMany({ where: { id: organizationId } });
    await prisma.membership.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    const user = await prisma.user.create({
      data: { id: userId, name: "Organization admin", email: "organization-profile@example.test" },
    });
    const organization = await prisma.organization.create({
      data: { name: `Organization profile ${crypto.randomUUID()}` },
    });
    organizationId = organization.id;
    await prisma.membership.create({
      data: { userId: user.id, organizationId, role: "ADMIN" },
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

  it("allows an ADMIN to update only their organization name", async () => {
    const response = await PATCH(new Request("http://localhost/api/organization", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Updated organization" }),
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      organization: { id: organizationId, name: "Updated organization" },
    });
    await expect(prisma.organization.findUnique({ where: { id: organizationId } })).resolves.toMatchObject({
      name: "Updated organization",
    });
  });

  it("rejects invalid organization names without changing persisted data", async () => {
    const response = await PATCH(new Request("http://localhost/api/organization", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: " " }),
    }));
    expect(response.status).toBe(400);
  });

  it("rejects a MEMBER from updating the organization", async () => {
    await prisma.membership.update({
      where: { userId_organizationId: { userId, organizationId } },
      data: { role: "MEMBER" },
    });
    const response = await PATCH(new Request("http://localhost/api/organization", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Unauthorized change" }),
    }));
    expect(response.status).toBe(403);
    await expect(prisma.organization.findUnique({ where: { id: organizationId } })).resolves.not.toMatchObject({
      name: "Unauthorized change",
    });
  });
});
