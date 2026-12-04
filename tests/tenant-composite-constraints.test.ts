import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";

describe("database-enforced tenant integrity", () => {
  let organizationAId = "";
  let organizationBId = "";
  let customerBId = "";
  let taxRateBId = "";
  let documentBId = "";

  beforeAll(async () => { await prisma.$connect(); });

  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const [organizationA, organizationB] = await Promise.all([
      prisma.organization.create({ data: { name: `Tenant integrity A ${suffix}` } }),
      prisma.organization.create({ data: { name: `Tenant integrity B ${suffix}` } }),
    ]);
    organizationAId = organizationA.id;
    organizationBId = organizationB.id;

    const [customerA, customerB] = await Promise.all([
      prisma.customer.create({ data: { organizationId: organizationAId, name: "Customer A" } }),
      prisma.customer.create({ data: { organizationId: organizationBId, name: "Customer B" } }),
    ]);
    customerBId = customerB.id;

    const taxRateB = await prisma.taxRate.create({
      data: { organizationId: organizationBId, name: "VAT B", percentage: "21" },
    });
    taxRateBId = taxRateB.id;

    const documentB = await prisma.document.create({
      data: {
        organizationId: organizationBId,
        type: "INVOICE",
        customerId: customerB.id,
        customerNameSnapshot: customerB.name,
        series: "F",
        year: 2026,
        status: "DRAFT",
        issueDate: new Date("2026-11-27T00:00:00.000Z"),
      },
    });
    documentBId = documentB.id;
    expect(customerA.organizationId).toBe(organizationAId);
  });

  afterEach(async () => {
    await prisma.organization.deleteMany({ where: { id: { in: [organizationAId, organizationBId].filter(Boolean) } } });
    organizationAId = "";
    organizationBId = "";
    customerBId = "";
    taxRateBId = "";
    documentBId = "";
  });

  afterAll(async () => { await prisma.$disconnect(); });

  it("rejects a product that references another tenant's tax rate", async () => {
    await expect(prisma.product.create({
      data: { organizationId: organizationAId, name: "Cross-tenant product", unitPriceCents: 100, taxRateId: taxRateBId },
    })).rejects.toMatchObject({ code: "P2003" });
  });

  it("rejects a document that references another tenant's customer", async () => {
    await expect(prisma.document.create({
      data: {
        organizationId: organizationAId,
        type: "INVOICE",
        customerId: customerBId,
        customerNameSnapshot: "Cross-tenant customer",
        series: "F",
        year: 2026,
        status: "DRAFT",
        issueDate: new Date("2026-11-27T00:00:00.000Z"),
      },
    })).rejects.toMatchObject({ code: "P2003" });
  });

  it("rejects an email log that pairs one tenant with another tenant's document", async () => {
    await expect(prisma.emailLog.create({
      data: {
        organizationId: organizationAId,
        documentId: documentBId,
        recipient: "recipient@example.test",
      },
    })).rejects.toMatchObject({ code: "P2003" });
  });

  it("rejects converting a quote across tenant boundaries", async () => {
    const customerA = await prisma.customer.create({
      data: { organizationId: organizationAId, name: "Customer A for quote" },
    });
    await expect(prisma.document.create({
      data: {
        organizationId: organizationAId,
        type: "INVOICE",
        customerId: customerA.id,
        customerNameSnapshot: customerA.name,
        series: "F",
        year: 2026,
        status: "DRAFT",
        issueDate: new Date("2026-11-27T00:00:00.000Z"),
        sourceQuoteId: documentBId,
      },
    })).rejects.toMatchObject({ code: "P2003" });
  });
});
