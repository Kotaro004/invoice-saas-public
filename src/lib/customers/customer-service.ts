import { prisma } from "@/lib/prisma";
import type { OrganizationContext } from "@/lib/tenancy/organization-context";
export type CustomerInput = { name: string; email?: string };
export function listCustomers(context: OrganizationContext) {
  return prisma.customer.findMany({ where: { organizationId: context.organizationId }, orderBy: { createdAt: "desc" } });
}
export function createCustomer(context: OrganizationContext, input: CustomerInput) {
  return prisma.customer.create({ data: { organizationId: context.organizationId, name: input.name, email: input.email || null } });
}
export function getCustomer(context: OrganizationContext, id: string) {
  return prisma.customer.findFirst({ where: { id, organizationId: context.organizationId } });
}
export async function updateCustomer(context: OrganizationContext, id: string, input: CustomerInput): Promise<boolean> {
  const result = await prisma.customer.updateMany({ where: { id, organizationId: context.organizationId }, data: { name: input.name, email: input.email || null } });
  return result.count === 1;
}
export async function deleteCustomer(context: OrganizationContext, id: string): Promise<boolean> {
  const result = await prisma.customer.deleteMany({ where: { id, organizationId: context.organizationId } });
  return result.count === 1;
}