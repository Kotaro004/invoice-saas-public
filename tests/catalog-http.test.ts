import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession, requestHeaders } = vi.hoisted(() => ({
  getSession: vi.fn(),
  requestHeaders: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: requestHeaders }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));

import { prisma } from "../src/lib/prisma";
import { POST as createProduct } from "../src/app/api/products/route";
import { GET as getProduct, PATCH as updateProduct } from "../src/app/api/products/[id]/route";
import { POST as createTaxRate } from "../src/app/api/tax-rates/route";
import { PATCH as updateTaxRate } from "../src/app/api/tax-rates/[id]/route";

describe("catalog HTTP tenant isolation", () => {
  const userAId = "catalog-http-user-a";
  const userBId = "catalog-http-user-b";
  let organizationAId = "";
  let organizationBId = "";
  let taxRateAId = "";
  let taxRateBId = "";
  let productBId = "";

  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    const names = ["Catalog HTTP organization A", "Catalog HTTP organization B"];
    const old = await prisma.organization.findMany({ where: { name: { in: names } }, select: { id: true } });
    const ids = old.map(item => item.id);
    await prisma.product.deleteMany({ where: { organizationId: { in: ids } } });
    await prisma.taxRate.deleteMany({ where: { organizationId: { in: ids } } });
    await prisma.membership.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
    await prisma.user.createMany({ data: [
      { id: userAId, name: "Catalog User A", email: "catalog-a@example.test" },
      { id: userBId, name: "Catalog User B", email: "catalog-b@example.test" },
    ] });
    const [a, b] = await Promise.all([
      prisma.organization.create({ data: { name: names[0] } }),
      prisma.organization.create({ data: { name: names[1] } }),
    ]);
    organizationAId = a.id; organizationBId = b.id;
    await prisma.membership.createMany({ data: [
      { userId: userAId, organizationId: organizationAId, role: "ADMIN" },
      { userId: userBId, organizationId: organizationBId, role: "ADMIN" },
    ] });
    const [taxA, taxB] = await Promise.all([
      prisma.taxRate.create({ data: { organizationId: organizationAId, name: "IVA A", percentage: "21" } }),
      prisma.taxRate.create({ data: { organizationId: organizationBId, name: "IVA B", percentage: "10" } }),
    ]);
    taxRateAId = taxA.id; taxRateBId = taxB.id;
    const product = await prisma.product.create({
      data: { organizationId: organizationBId, name: "Producto privado B", unitPriceCents: 1000, taxRateId: taxRateBId },
    });
    productBId = product.id;
    getSession.mockReset(); requestHeaders.mockReset();
    getSession.mockResolvedValue({ user: { id: userAId } });
    requestHeaders.mockResolvedValue(new Headers({ "x-organization-id": organizationAId }));
  });
  afterAll(async () => {
    const ids = [organizationAId, organizationBId].filter(Boolean);
    await prisma.product.deleteMany({ where: { organizationId: { in: ids } } });
    await prisma.taxRate.deleteMany({ where: { organizationId: { in: ids } } });
    await prisma.membership.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
    await prisma.$disconnect();
  });

  it("rejects a product linked to another organization's tax rate", async () => {
    const response = await createProduct(new Request("http://localhost/api/products", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Invalid cross-tenant product", unitPriceCents: 1000, taxRateId: taxRateBId }),
    }));
    expect(response.status).toBe(404);
    await expect(prisma.product.findMany({ where: { name: "Invalid cross-tenant product" } })).resolves.toHaveLength(0);
  });

  it("does not expose another organization's product", async () => {
    const response = await getProduct(new Request("http://localhost/api/products"), { params: Promise.resolve({ id: productBId }) });
    expect(response.status).toBe(404);
  });

  it("archives a product without physically deleting it", async () => {
    const created = await createProduct(new Request("http://localhost/api/products", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Producto A", unitPriceCents: 2500, taxRateId: taxRateAId }),
    }));
    const body = await created.json() as { product: { id: string } };
    expect(created.status).toBe(201);
    const response = await updateProduct(new Request("http://localhost/api/products", {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Producto A", unitPriceCents: 2500, taxRateId: taxRateAId, isActive: false }),
    }), { params: Promise.resolve({ id: body.product.id }) });
    expect(response.status).toBe(200);
    await expect(prisma.product.findUnique({ where: { id: body.product.id } })).resolves.toMatchObject({ isActive: false });
  });

  it("returns a conflict when a tax rate name is duplicated in the same organization", async () => {
    const response = await createTaxRate(new Request("http://localhost/api/tax-rates", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "IVA A", percentage: "21" }),
    }));
    expect(response.status).toBe(409);
  });

  it("creates and archives a tax rate within the active organization", async () => {
    const created = await createTaxRate(new Request("http://localhost/api/tax-rates", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "IVA reducido A", percentage: "10" }),
    }));
    const body = await created.json() as { taxRate: { id: string } };
    expect(created.status).toBe(201);
    const response = await updateTaxRate(new Request("http://localhost/api/tax-rates", {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "IVA reducido A", percentage: "10", isActive: false }),
    }), { params: Promise.resolve({ id: body.taxRate.id }) });
    expect(response.status).toBe(200);
    await expect(prisma.taxRate.findUnique({ where: { id: body.taxRate.id } })).resolves.toMatchObject({ isActive: false });
  });
});
