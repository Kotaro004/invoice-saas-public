import { prisma } from "@/lib/prisma";
import type { OrganizationContext } from "@/lib/tenancy/organization-context";

export function listProducts(ctx: OrganizationContext) {
  return prisma.product.findMany({ where: { organizationId: ctx.organizationId }, orderBy: { createdAt: "desc" } });
}
export async function createProduct(ctx: OrganizationContext, data: { name: string; description?: string; unitPriceCents: number; taxRateId?: string | null; isActive?: boolean }) {
  if (data.taxRateId) {
    const tax = await prisma.taxRate.findFirst({ where: { id: data.taxRateId, organizationId: ctx.organizationId } });
    if (!tax) throw new Error("TAX_RATE_NOT_FOUND");
  }
  return prisma.product.create({ data: { ...data, organizationId: ctx.organizationId, description: data.description || null } });
}
export function getProduct(ctx: OrganizationContext, id: string) {
  return prisma.product.findFirst({ where: { id, organizationId: ctx.organizationId } });
}
export async function updateProduct(ctx: OrganizationContext, id: string, data: { name: string; description?: string; unitPriceCents: number; taxRateId?: string | null; isActive?: boolean }) {
  if (data.taxRateId) {
    const tax = await prisma.taxRate.findFirst({ where: { id: data.taxRateId, organizationId: ctx.organizationId } });
    if (!tax) throw new Error("TAX_RATE_NOT_FOUND");
  }
  const result = await prisma.product.updateMany({ where: { id, organizationId: ctx.organizationId }, data: { ...data, description: data.description || null } });
  return result.count === 1;
}
export async function deleteProduct(ctx: OrganizationContext, id: string) {
  const result = await prisma.product.updateMany({ where: { id, organizationId: ctx.organizationId }, data: { isActive: false } });
  return result.count === 1;
}
export function getTaxRate(ctx: OrganizationContext, id: string) {
  return prisma.taxRate.findFirst({ where: { id, organizationId: ctx.organizationId } });
}
export function listTaxRates(ctx: OrganizationContext) {
  return prisma.taxRate.findMany({ where: { organizationId: ctx.organizationId }, orderBy: { percentage: "desc" } });
}
export function createTaxRate(ctx: OrganizationContext, data: { name: string; percentage: string; isActive?: boolean }) {
  return prisma.taxRate.create({ data: { ...data, organizationId: ctx.organizationId } });
}
export async function updateTaxRate(ctx: OrganizationContext, id: string, data: { name: string; percentage: string; isActive?: boolean }) {
  const result = await prisma.taxRate.updateMany({ where: { id, organizationId: ctx.organizationId }, data });
  return result.count === 1;
}
export async function deleteTaxRate(ctx: OrganizationContext, id: string) {
  const result = await prisma.taxRate.updateMany({ where: { id, organizationId: ctx.organizationId }, data: { isActive: false } });
  return result.count === 1;
}
