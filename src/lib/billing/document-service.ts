import { Prisma, type DocumentStatus, type DocumentType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { PrismaClient } from "@prisma/client";
import type { OrganizationContext } from "@/lib/tenancy/organization-context";
import { calculateDocumentTotals, calculateLineAmounts } from "./money";
import { getOrganizationPlan, PLAN_LIMITS } from "./plan-service";

type LineInput = { description: string; quantity: string; unitPriceCents: number; taxPercentage: string };
type DocumentInput = { customerId: string; issueDate: string; dueDate?: string | null; currency: string; notes?: string | null; lines: LineInput[] };

function documentYear(date: string) { return Number(date.slice(0, 4)); }

function snapshotLines(lines: LineInput[]) {
  const calculated = lines.map((line, position) => ({
    position, description: line.description, quantity: new Prisma.Decimal(line.quantity),
    unitPriceCents: line.unitPriceCents, taxPercentage: new Prisma.Decimal(line.taxPercentage),
    ...calculateLineAmounts(line),
  }));
  const totals = calculateDocumentTotals(calculated.map((line) => ({ ...line, taxPercentage: line.taxPercentage.toString() })));
  return { calculated, totals: { subtotalCents: totals.subtotalCents, taxTotalCents: totals.taxTotalCents, totalCents: totals.totalCents } };
}

function presentDocument<T extends { lines: Array<{ lineSubtotalCents: number; taxAmountCents: number; lineTotalCents: number; taxPercentage: Prisma.Decimal | string }>; status: string; dueDate: Date | null; number: number | null; series: string; year: number }>(doc: T) {
  const totals = calculateDocumentTotals(doc.lines.map((line) => ({ ...line, taxPercentage: line.taxPercentage.toString() })));
  const overdue = doc.status === "ISSUED" && isOverdue(doc.dueDate);
  return { ...doc, status: overdue ? "OVERDUE" : doc.status, documentNumber: doc.number === null ? null : `${doc.series}-${doc.year}-${String(doc.number).padStart(4, "0")}`, taxBreakdown: totals.taxBreakdown };
}

function isOverdue(dueDate: Date | null, now = new Date()) {
  if (!dueDate) return false;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return dueDate.getTime() < today;
}

export async function listDocuments(ctx: OrganizationContext) {
  const documents = await prisma.document.findMany({ where: { organizationId: ctx.organizationId }, include: { lines: { orderBy: { position: "asc" } } }, orderBy: { createdAt: "desc" } });
  return documents.map(presentDocument);
}
export async function getDocument(ctx: OrganizationContext, id: string) {
  const doc = await prisma.document.findFirst({ where: { id, organizationId: ctx.organizationId }, include: { lines: { orderBy: { position: "asc" } }, customer: true } });
  if (!doc) return null;
  return presentDocument(doc);
}
export async function createDocument(ctx: OrganizationContext, type: DocumentType, input: DocumentInput) {
  const [customer, organization] = await Promise.all([
    prisma.customer.findFirst({ where: { id: input.customerId, organizationId: ctx.organizationId } }),
    prisma.organization.findUnique({ where: { id: ctx.organizationId }, select: { name: true } }),
  ]);
  if (!customer) throw new Error("CUSTOMER_NOT_FOUND");
  if (!organization) throw new Error("ORGANIZATION_NOT_FOUND");
  const { calculated, totals } = snapshotLines(input.lines);
  const created = await prisma.document.create({
    data: {
      organizationId: ctx.organizationId, type, customerId: input.customerId,
      customerNameSnapshot: customer.name, customerEmailSnapshot: customer.email, issuerNameSnapshot: organization.name,
      series: type === "INVOICE" ? "F" : "P", year: documentYear(input.issueDate),
      status: "DRAFT", issueDate: new Date(input.issueDate), dueDate: input.dueDate ? new Date(input.dueDate) : null,
      currency: input.currency, notes: input.notes || null, ...totals,
      lines: { create: calculated },
    }, include: { lines: true },
  });
  return presentDocument(created);
}
export async function updateDraftDocument(ctx: OrganizationContext, id: string, input: Partial<DocumentInput>) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Document" WHERE "id"=${id} AND "organizationId"=${ctx.organizationId} FOR UPDATE`;
    const current = await tx.document.findFirst({ where: { id, organizationId: ctx.organizationId } });
    if (!current) return null;
    if (current.status !== "DRAFT") throw new Error("DOCUMENT_IMMUTABLE");
    let customerSnapshot: { name: string; email: string | null } | null = null;
    if (input.customerId) {
      const customer = await tx.customer.findFirst({ where: { id: input.customerId, organizationId: ctx.organizationId } });
      if (!customer) throw new Error("CUSTOMER_NOT_FOUND");
      customerSnapshot = { name: customer.name, email: customer.email };
    }
    const data: Prisma.DocumentUpdateInput = {};
    if (input.customerId && customerSnapshot) { data.customer = { connect: { id: input.customerId } }; data.customerNameSnapshot = customerSnapshot.name; data.customerEmailSnapshot = customerSnapshot.email; }
    if (input.issueDate) { data.issueDate = new Date(input.issueDate); data.year = documentYear(input.issueDate); }
    if (input.dueDate !== undefined) data.dueDate = input.dueDate ? new Date(input.dueDate) : null;
    if (input.currency) data.currency = input.currency;
    if (input.notes !== undefined) data.notes = input.notes || null;
    if (input.lines) {
      const { calculated, totals } = snapshotLines(input.lines);
      Object.assign(data, totals);
      await tx.documentLine.deleteMany({ where: { documentId: id } });
      data.lines = { create: calculated };
    }
    return presentDocument(await tx.document.update({ where: { id }, data, include: { lines: true } }));
  });
}
export async function deleteDraftDocument(ctx: OrganizationContext, id: string) {
  const result = await prisma.document.deleteMany({ where: { id, organizationId: ctx.organizationId, status: "DRAFT" } });
  return result.count === 1;
}
export async function issueDocument(ctx: OrganizationContext, id: string, database: PrismaClient = prisma) {
  return database.$transaction(async (tx) => {
    // A single organization row serializes all invoice emissions, including different years/series.
    await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${ctx.organizationId} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "Document" WHERE "id"=${id} AND "organizationId"=${ctx.organizationId} FOR UPDATE`;
    const doc = await tx.document.findFirst({ where: { id, organizationId: ctx.organizationId } });
    if (!doc) return null;
    if (doc.status !== "DRAFT") throw new Error("INVALID_DOCUMENT_TRANSITION");

    const issuedAt = new Date();
    if (doc.type === "INVOICE") {
      const plan = await getOrganizationPlan(tx, ctx.organizationId, issuedAt);
      if (plan === "FREE") {
        const monthStart = new Date(Date.UTC(issuedAt.getUTCFullYear(), issuedAt.getUTCMonth(), 1));
        const nextMonthStart = new Date(Date.UTC(issuedAt.getUTCFullYear(), issuedAt.getUTCMonth() + 1, 1));
        const issuedThisMonth = await tx.document.count({
          where: { organizationId: ctx.organizationId, type: "INVOICE", issuedAt: { gte: monthStart, lt: nextMonthStart } },
        });
        if (issuedThisMonth >= PLAN_LIMITS.FREE.invoicesPerMonth) throw new Error("PLAN_LIMIT_REACHED");
      }
    }

    const year = doc.year;
    const series = doc.type === "INVOICE" ? "F" : "P";
    await tx.$executeRaw`INSERT INTO "DocumentCounter" ("id","organizationId","series","year","lastNumber") VALUES (${crypto.randomUUID()},${ctx.organizationId},${series},${year},0) ON CONFLICT ("organizationId","series","year") DO NOTHING`;
    await tx.$queryRaw`SELECT "id" FROM "DocumentCounter" WHERE "organizationId"=${ctx.organizationId} AND "series"=${series} AND "year"=${year} FOR UPDATE`;
    const counter = await tx.documentCounter.update({ where: { organizationId_series_year: { organizationId: ctx.organizationId, series, year } }, data: { lastNumber: { increment: 1 } } });
    return presentDocument(await tx.document.update({ where: { id }, data: { status: doc.type === "INVOICE" ? "ISSUED" : "SENT", series, year, number: counter.lastNumber, issuedAt }, include: { lines: true } }));
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
export async function transitionQuote(ctx: OrganizationContext, id: string, status: "ACCEPTED" | "REJECTED") {
  const allowed: DocumentStatus = status;
  const result = await prisma.document.updateMany({ where: { id, organizationId: ctx.organizationId, type: "QUOTE", status: "SENT" }, data: { status: allowed, acceptedAt: status === "ACCEPTED" ? new Date() : null } });
  return result.count === 1;
}
export async function convertAcceptedQuote(ctx: OrganizationContext, id: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Document" WHERE "id"=${id} AND "organizationId"=${ctx.organizationId} FOR UPDATE`;
    const quote = await tx.document.findFirst({ where: { id, organizationId: ctx.organizationId }, include: { lines: { orderBy: { position: "asc" } } } });
    if (!quote) return null;
    if (quote.type !== "QUOTE" || quote.status !== "ACCEPTED") throw new Error("QUOTE_NOT_ACCEPTED");
    const invoice = await tx.document.create({
      data: {
        organizationId: ctx.organizationId, type: "INVOICE", customerId: quote.customerId,
        customerNameSnapshot: quote.customerNameSnapshot, customerEmailSnapshot: quote.customerEmailSnapshot, issuerNameSnapshot: quote.issuerNameSnapshot,
        series: "F", year: new Date().getUTCFullYear(), status: "DRAFT",
        issueDate: new Date(), dueDate: quote.dueDate, currency: quote.currency, notes: quote.notes,
        subtotalCents: quote.subtotalCents, taxTotalCents: quote.taxTotalCents, totalCents: quote.totalCents,
        sourceQuoteId: quote.id,
        lines: { create: quote.lines.map((line) => ({
          position: line.position, description: line.description, quantity: line.quantity,
          unitPriceCents: line.unitPriceCents, taxPercentage: line.taxPercentage,
          lineSubtotalCents: line.lineSubtotalCents, taxAmountCents: line.taxAmountCents, lineTotalCents: line.lineTotalCents,
        })) },
      }, include: { lines: true },
    });
    return presentDocument(invoice);
  });
}
export async function cancelIssuedInvoice(ctx: OrganizationContext, id: string) {
  const result = await prisma.document.updateMany({ where: { id, organizationId: ctx.organizationId, type: "INVOICE", status: "ISSUED" }, data: { status: "CANCELLED", cancelledAt: new Date() } });
  return result.count ===  1;
}
export async function markInvoicePaid(ctx: OrganizationContext, id: string) {
  const result = await prisma.document.updateMany({ where: { id, organizationId: ctx.organizationId, type: "INVOICE", status: "ISSUED" }, data: { status: "PAID" } });
  return result.count === 1;
}
