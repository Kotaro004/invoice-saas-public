import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const { getSession, requestHeaders } = vi.hoisted(() => ({
  getSession: vi.fn(),
  requestHeaders: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: requestHeaders }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));

import { prisma } from "../src/lib/prisma";
import { createDocument, issueDocument } from "../src/lib/billing/document-service";
import { GET as downloadPdf } from "../src/app/api/documents/[id]/pdf/route";

describe("document PDF HTTP tenant isolation", () => {
  const userAId = "pdf-http-user-a";
  const userBId = "pdf-http-user-b";
  let organizationAId = "";
  let organizationBId = "";
  let customerAId = "";
  let documentAId = "";
  let documentBId = "";
  let storageDir = "";

  beforeAll(async () => {
    await prisma.$connect();
    storageDir = await mkdtemp(path.join(tmpdir(), "invoice-saas-pdf-http-"));
    process.env.PDF_STORAGE_DIR = storageDir;
  });

  beforeEach(async () => {
    await prisma.emailLog.deleteMany({ where: { organizationId: { in: [organizationAId, organizationBId].filter(Boolean) } } });
    await prisma.documentLine.deleteMany({ where: { document: { organizationId: { in: [organizationAId, organizationBId].filter(Boolean) } } } });
    await prisma.document.deleteMany({ where: { organizationId: { in: [organizationAId, organizationBId].filter(Boolean) } } });
    await prisma.customer.deleteMany({ where: { organizationId: { in: [organizationAId, organizationBId].filter(Boolean) } } });
    await prisma.membership.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [organizationAId, organizationBId].filter(Boolean) } } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });

    await prisma.user.createMany({ data: [
      { id: userAId, name: "PDF HTTP A", email: "pdf-http-a@example.test" },
      { id: userBId, name: "PDF HTTP B", email: "pdf-http-b@example.test" },
    ] });
    const [organizationA, organizationB] = await Promise.all([
      prisma.organization.create({ data: { name: "PDF HTTP organization A" } }),
      prisma.organization.create({ data: { name: "PDF HTTP organization B" } }),
    ]);
    organizationAId = organizationA.id;
    organizationBId = organizationB.id;
    await prisma.membership.createMany({ data: [
      { userId: userAId, organizationId: organizationAId, role: "ADMIN" },
      { userId: userBId, organizationId: organizationBId, role: "ADMIN" },
    ] });
    const [customerA, customerB] = await Promise.all([
      prisma.customer.create({ data: { organizationId: organizationAId, name: "PDF Customer A" } }),
      prisma.customer.create({ data: { organizationId: organizationBId, name: "PDF Customer B" } }),
    ]);
    customerAId = customerA.id;
    const [draftA, draftB] = await Promise.all([
      createDocument({ userId: userAId, organizationId: organizationAId, role: "ADMIN" }, "INVOICE", {
        customerId: customerA.id, issueDate: "2026-11-26T00:00:00.000Z", currency: "EUR",
        lines: [{ description: "Servicio A", quantity: "1", unitPriceCents: 1000, taxPercentage: "21" }],
      }),
      createDocument({ userId: userBId, organizationId: organizationBId, role: "ADMIN" }, "INVOICE", {
        customerId: customerB.id, issueDate: "2026-11-26T00:00:00.000Z", currency: "EUR",
        lines: [{ description: "Servicio B", quantity: "1", unitPriceCents: 2000, taxPercentage: "21" }],
      }),
    ]);
    const [issuedA, issuedB] = await Promise.all([
      issueDocument({ userId: userAId, organizationId: organizationAId, role: "ADMIN" }, draftA.id),
      issueDocument({ userId: userBId, organizationId: organizationBId, role: "ADMIN" }, draftB.id),
    ]);
    documentAId = issuedA!.id;
    documentBId = issuedB!.id;

    getSession.mockReset();
    requestHeaders.mockReset();
    getSession.mockResolvedValue({ user: { id: userAId } });
    requestHeaders.mockResolvedValue(new Headers({ "x-organization-id": organizationAId }));
  });

  afterAll(async () => {
    await prisma.emailLog.deleteMany({ where: { organizationId: { in: [organizationAId, organizationBId].filter(Boolean) } } });
    await prisma.documentLine.deleteMany({ where: { document: { organizationId: { in: [organizationAId, organizationBId].filter(Boolean) } } } });
    await prisma.document.deleteMany({ where: { organizationId: { in: [organizationAId, organizationBId].filter(Boolean) } } });
    await prisma.customer.deleteMany({ where: { organizationId: { in: [organizationAId, organizationBId].filter(Boolean) } } });
    await prisma.membership.deleteMany({ where: { userId: { in: [userAId, userBId] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [organizationAId, organizationBId].filter(Boolean) } } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
    await prisma.$disconnect();
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
    delete process.env.PDF_STORAGE_DIR;
  });

  it("streams a PDF only for a document in the authenticated organization", async () => {
    const response = await downloadPdf(new Request("http://localhost/api/documents/pdf"), {
      params: Promise.resolve({ id: documentAId }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await response.arrayBuffer()).subarray(0, 4).toString()).toBe("%PDF");
  });

  it("returns 404 when a tenant requests another organization's PDF", async () => {
    const response = await downloadPdf(new Request("http://localhost/api/documents/pdf"), {
      params: Promise.resolve({ id: documentBId }),
    });
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "Documento no encontrado." });
  });
});
