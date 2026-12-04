import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import { deleteCustomer, getCustomer, updateCustomer } from "../src/lib/customers/customer-service";
import { resolveOrganizationContext } from "../src/lib/tenancy/organization-context";
import { customerSchema } from "../src/lib/customers/customer-schema";
describe("tenant isolation", () => {
 let userA: string; let organizationA: string; let organizationB: string; let customerB: string;
 beforeAll(async () => { await prisma.$connect(); });
 beforeEach(async () => {
  await prisma.document.deleteMany(); await prisma.customer.deleteMany(); await prisma.membership.deleteMany(); await prisma.organization.deleteMany();
  await prisma.account.deleteMany(); await prisma.session.deleteMany(); await prisma.verification.deleteMany(); await prisma.user.deleteMany();
  const a = await prisma.user.create({ data: { id: "user-a", name: "User A", email: "a@example.test" } });
  const b = await prisma.user.create({ data: { id: "user-b", name: "User B", email: "b@example.test" } }); userA = a.id;
  const orgA = await prisma.organization.create({ data: { name: "Organization A" } });
  const orgB = await prisma.organization.create({ data: { name: "Organization B" } }); organizationA = orgA.id; organizationB = orgB.id;
  await prisma.membership.createMany({ data: [{ userId: a.id, organizationId: orgA.id, role: "ADMIN" }, { userId: b.id, organizationId: orgB.id, role: "ADMIN" }] });
  const customer = await prisma.customer.create({ data: { organizationId: orgB.id, name: "Private customer" } }); customerB = customer.id;
 });
 afterAll(async () => { await prisma.$disconnect(); });
 it("does not return another organization's customer (GET)", async () => { const context = await resolveOrganizationContext(userA, organizationA); expect(context).not.toBeNull(); await expect(getCustomer(context!, customerB)).resolves.toBeNull(); });
 it("does not update another organization's customer (PATCH)", async () => { const context = (await resolveOrganizationContext(userA, organizationA))!; await expect(updateCustomer(context, customerB, { name: "Hijacked" })).resolves.toBe(false); expect((await prisma.customer.findUnique({ where: { id: customerB } }))?.name).toBe("Private customer"); });
 it("does not delete another organization's customer (DELETE)", async () => { const context = (await resolveOrganizationContext(userA, organizationA))!; await expect(deleteCustomer(context, customerB)).resolves.toBe(false); await expect(prisma.customer.findUnique({ where: { id: customerB } })).resolves.not.toBeNull(); });
 it("rejects users without membership", async () => { await expect(resolveOrganizationContext(userA, organizationB)).resolves.toBeNull(); });
 it("rejects malformed customer input", () => { expect(customerSchema.safeParse({ name: "", email: "not-an-email", extra: "x" }).success).toBe(false); });
});