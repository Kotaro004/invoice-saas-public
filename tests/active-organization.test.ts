import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { getCookieValue } = vi.hoisted(() => ({ getCookieValue: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: getCookieValue })) }));

import { prisma } from "../src/lib/prisma";
import { getActiveOrganizationMembership } from "../src/lib/tenancy/active-organization";

describe("active organization membership resolver", () => {
  const userId = "active-org-resolver-user";
  let firstOrganizationId = "";
  let secondOrganizationId = "";

  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    await prisma.membership.deleteMany({ where: { userId } });
    await prisma.organization.deleteMany({ where: { name: { in: ["Resolver first organization", "Resolver second organization"] } } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.user.create({ data: { id: userId, name: "Resolver User", email: "active-org-resolver@example.test" } });
    const first = await prisma.organization.create({ data: { name: "Resolver first organization" } });
    const second = await prisma.organization.create({ data: { name: "Resolver second organization" } });
    firstOrganizationId = first.id;
    secondOrganizationId = second.id;
    await prisma.membership.createMany({ data: [
      { userId, organizationId: firstOrganizationId, role: "ADMIN" },
      { userId, organizationId: secondOrganizationId, role: "MEMBER" },
    ] });
    getCookieValue.mockReset();
    getCookieValue.mockReturnValue({ value: secondOrganizationId });
  });
  afterAll(async () => {
    await prisma.membership.deleteMany({ where: { userId } });
    await prisma.organization.deleteMany({ where: { id: { in: [firstOrganizationId, secondOrganizationId] } } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await prisma.$disconnect();
  });

  it("uses the selected organization only when the user has a membership", async () => {
    const result = await getActiveOrganizationMembership(userId);
    expect(result.membership).toMatchObject({ organizationId: secondOrganizationId, role: "MEMBER" });
    expect(result.memberships).toHaveLength(2);
  });

  it("falls back to the first membership when the saved organization is no longer accessible", async () => {
    getCookieValue.mockReturnValue({ value: "organization-from-another-user" });
    const result = await getActiveOrganizationMembership(userId);
    expect(result.membership).toMatchObject({ organizationId: firstOrganizationId, role: "ADMIN" });
  });

  it("returns no active organization when the user has no memberships", async () => {
    await prisma.membership.deleteMany({ where: { userId } });
    const result = await getActiveOrganizationMembership(userId);
    expect(result.membership).toBeNull();
    expect(result.memberships).toEqual([]);
  });
});
