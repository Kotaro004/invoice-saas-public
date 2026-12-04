import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from "vitest";
const { getSession, requestHeaders } = vi.hoisted(() => ({
  getSession: vi.fn(),
  requestHeaders: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: requestHeaders }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession } },
}));

import { prisma } from "../src/lib/prisma";
import { GET as listCustomers } from "../src/app/api/customers/route";
import {
  requireOrganizationContext,
} from "../src/lib/tenancy/organization-context";

describe("tenant authorization HTTP responses and role guard", () => {
  const userId = "authorization-test-user";
  let organizationId: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.document.deleteMany();
    await prisma.customer.deleteMany();
    await prisma.membership.deleteMany({ where: { userId } });
    await prisma.organization.deleteMany({ where: { name: "Authorization test organization" } });
    await prisma.user.deleteMany({ where: { id: userId } });

    await prisma.user.create({
      data: { id: userId, name: "Authorization test user", email: "authorization@example.test" },
    });
    const organization = await prisma.organization.create({
      data: { name: "Authorization test organization" },
    });
    organizationId = organization.id;

    requestHeaders.mockResolvedValue(new Headers({ "x-organization-id": organizationId }));
    getSession.mockResolvedValue({ user: { id: userId } });
  });

  afterAll(async () => {
    await prisma.document.deleteMany();
    await prisma.customer.deleteMany();
    await prisma.membership.deleteMany({ where: { userId } });
    await prisma.organization.deleteMany({ where: { name: "Authorization test organization" } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("returns HTTP 403 from the customer endpoint when the user has no organization membership", async () => {
    const response = await listCustomers();
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: "No perteneces a esta organización.",
    });
  });

  it("rejects MEMBER when an ADMIN context is required", async () => {
    await prisma.membership.create({
      data: { userId, organizationId, role: "MEMBER" },
    });

    await expect(requireOrganizationContext("ADMIN")).rejects.toMatchObject({
      name: "TenantAccessError",
      status: 403,
      message: "Se requiere el rol de administrador.",
    });
  });

  it("allows ADMIN when an ADMIN context is required", async () => {
    await prisma.membership.create({
      data: { userId, organizationId, role: "ADMIN" },
    });

    await expect(requireOrganizationContext("ADMIN")).resolves.toMatchObject({
      userId,
      organizationId,
      role: "ADMIN",
    });
  });

  it("returns HTTP 401 when there is no authenticated session", async () => {
    getSession.mockResolvedValueOnce(null);
    const response = await listCustomers();
    expect(response.status).toBe(401);
  });

  it("returns HTTP 400 when the organization header is missing", async () => {
    requestHeaders.mockResolvedValueOnce(new Headers());
    const response = await listCustomers();
    expect(response.status).toBe(400);
  });
});
