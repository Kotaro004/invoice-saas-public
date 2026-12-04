import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { prisma } from "../src/lib/prisma";
import { createDocument, issueDocument } from "../src/lib/billing/document-service";
import { generateDocumentPdf, readDocumentPdf } from "../src/lib/billing/document-pdf-service";
import type { OrganizationContext } from "../src/lib/tenancy/organization-context";

describe("document PDF generation", () => {
  let storageDir: string;
  let organizationId: string;
  let customerId: string;
  let context: OrganizationContext;

  beforeAll(async () => {
    await prisma.$connect();
    storageDir = await mkdtemp(path.join(tmpdir(), "invoice-saas-pdf-"));
    process.env.PDF_STORAGE_DIR = storageDir;
    const user = await prisma.user.create({
      data: { id: `pdf-user-${crypto.randomUUID()}`, name: "PDF Test", email: `pdf-${crypto.randomUUID()}@example.test` },
    });
    const organization = await prisma.organization.create({ data: { name: "Original Issuer" } });
    const customer = await prisma.customer.create({
      data: { organizationId: organization.id, name: "Original Customer", email: "customer@example.test" },
    });
    organizationId = organization.id;
    customerId = customer.id;
    context = { userId: user.id, organizationId, role: "ADMIN" };
  });

  afterAll(async () => {
    await prisma.$disconnect();
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
    delete process.env.PDF_STORAGE_DIR;
  });

  it("stores an immutable PDF snapshot and reuses it on retry", async () => {
    const draft = await createDocument(context, "QUOTE", {
      customerId,
      issueDate: "2026-11-25T00:00:00.000Z",
      currency: "EUR",
      lines: [{ description: "Consultoría", quantity: "2", unitPriceCents: 12500, taxPercentage: "21" }],
    });
    const issued = await issueDocument(context, draft.id);
    expect(issued?.status).toBe("SENT");

    await prisma.organization.update({ where: { id: organizationId }, data: { name: "Changed Issuer" } });
    await prisma.customer.update({ where: { id: customerId }, data: { name: "Changed Customer", email: "changed@example.test" } });

    const first = await generateDocumentPdf(organizationId, draft.id);
    const pdf = await readDocumentPdf(organizationId, draft.id);
    expect(pdf?.subarray(0, 4).toString()).toBe("%PDF");
    expect(first.storageKey).toBe(`${organizationId}/${draft.id}.pdf`);

    const stored = await prisma.document.findUniqueOrThrow({ where: { id: draft.id } });
    expect(stored.issuerNameSnapshot).toBe("Original Issuer");
    expect(stored.customerNameSnapshot).toBe("Original Customer");
    expect(stored.customerEmailSnapshot).toBe("customer@example.test");
    expect(stored.pdfStorageKey).toBe(first.storageKey);
    expect(stored.pdfGeneratedAt).not.toBeNull();

    const retry = await generateDocumentPdf(organizationId, draft.id);
    expect(retry.reused).toBe(true);
    expect(retry.storageKey).toBe(first.storageKey);
    expect(retry.generatedAt).toEqual(first.generatedAt);
  });

  it("does not expose documents from another organization", async () => {
    await expect(generateDocumentPdf("another-organization", "missing-document")).rejects.toThrow("DOCUMENT_NOT_FOUND");
  });
});
