import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import { calculateDocumentTotals, calculateLineAmounts } from "../src/lib/billing/money";
import { createProduct, createTaxRate, listProducts, listTaxRates } from "../src/lib/billing/catalog-service";
import { createDocument, convertAcceptedQuote, deleteDraftDocument, issueDocument, listDocuments, transitionQuote, updateDraftDocument, cancelIssuedInvoice } from "../src/lib/billing/document-service";
import { createMembershipWithinTransaction, getEffectivePlan } from "../src/lib/billing/plan-service";
import type { OrganizationContext } from "../src/lib/tenancy/organization-context";

describe("billing core", () => {
  let orgA: string; let orgB: string; let customerA: string; let customerB: string;
  let ctxA: OrganizationContext; let ctxB: OrganizationContext;
  beforeAll(async () => { vi.stubEnv("STRIPE_PRO_PRICE_ID", "price_pro_test"); await prisma.$connect(); });
  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const userA = await prisma.user.create({ data: { id: `billing-a-${suffix}`, name: "Billing A", email: `billing-a-${suffix}@example.test` } });
    const userB = await prisma.user.create({ data: { id: `billing-b-${suffix}`, name: "Billing B", email: `billing-b-${suffix}@example.test` } });
    const a = await prisma.organization.create({ data: { name: `Billing A ${suffix}` } });
    const b = await prisma.organization.create({ data: { name: `Billing B ${suffix}` } });
    orgA = a.id; orgB = b.id;
    await prisma.membership.createMany({ data: [{ userId: userA.id, organizationId: orgA, role: "ADMIN" }, { userId: userB.id, organizationId: orgB, role: "ADMIN" }] });
    customerA = (await prisma.customer.create({ data: { organizationId: orgA, name: "Customer A" } })).id;
    customerB = (await prisma.customer.create({ data: { organizationId: orgB, name: "Customer B" } })).id;
    ctxA = { userId: userA.id, organizationId: orgA, role: "ADMIN" };
    ctxB = { userId: userB.id, organizationId: orgB, role: "ADMIN" };
  });
  afterAll(async () => { await prisma.$disconnect(); vi.unstubAllEnvs(); });

  it("rounds each line and sums the tax amounts: three 0.33 EUR lines at 21%", () => {
    const lines = Array.from({ length: 3 }, () => ({ ...calculateLineAmounts({ quantity: "1", unitPriceCents: 33, taxPercentage: "21" }), taxPercentage: "21" }));
    expect(lines.map((line) => line.taxAmountCents)).toEqual([7, 7, 7]);
    expect(calculateDocumentTotals(lines)).toMatchObject({ subtotalCents: 99, taxTotalCents: 21, totalCents: 120, taxBreakdown: [{ percentage: "21", taxAmountCents: 21 }] });
  });

  it("sums multiple VAT rates from line-level rounded tax values", () => {
    const lines = [
      { ...calculateLineAmounts({ quantity: "1", unitPriceCents: 100, taxPercentage: "21" }), taxPercentage: "21" },
      { ...calculateLineAmounts({ quantity: "1", unitPriceCents: 100, taxPercentage: "10" }), taxPercentage: "10" },
      { ...calculateLineAmounts({ quantity: "1", unitPriceCents: 100, taxPercentage: "4" }), taxPercentage: "4" },
    ];
    expect(calculateDocumentTotals(lines)).toMatchObject({ subtotalCents: 300, taxTotalCents: 35, totalCents: 335, taxBreakdown: [{ percentage: "21", taxAmountCents: 21 }, { percentage: "10", taxAmountCents: 10 }, { percentage: "4", taxAmountCents: 4 }] });
  });

  it("isolates products and tax rates between organizations", async () => {
    const tax = await createTaxRate(ctxB, { name: "VAT 21", percentage: "21" });
    await createProduct(ctxB, { name: "Other tenant product", unitPriceCents: 100, taxRateId: tax.id });
    expect(await listProducts(ctxA)).toHaveLength(0);
    expect(await listTaxRates(ctxA)).toHaveLength(0);
    await expect(createProduct(ctxA, { name: "Invalid cross-tenant tax", unitPriceCents: 100, taxRateId: tax.id })).rejects.toThrow("TAX_RATE_NOT_FOUND");
  });

  it("does not expose documents belonging to another organization", async () => {
    await createDocument(ctxB, "QUOTE", { customerId: customerB, issueDate: "2026-11-25T00:00:00.000Z", currency: "EUR", lines: [{ description: "Private", quantity: "1", unitPriceCents: 100, taxPercentage: "21" }] });
    expect(await listDocuments(ctxA)).toHaveLength(0);
  });

  it("assigns consecutive numbers across simultaneous issues and resets by issue year", async () => {
    const makeInvoice = (customerId: string, date: string) => createDocument(ctxA, "INVOICE", { customerId, issueDate: date, currency: "EUR", lines: [{ description: "Work", quantity: "1", unitPriceCents: 100, taxPercentage: "0" }] });
    const [first, second] = await Promise.all([makeInvoice(customerA, "2026-12-31T23:59:00.000Z"), makeInvoice(customerA, "2026-12-31T23:59:30.000Z")]);
    const issued = await Promise.all([issueDocument(ctxA, first.id), issueDocument(ctxA, second.id)]);
    expect(issued.map((d) => d?.number).sort()).toEqual([1, 2]);
    expect(issued.every((d) => d?.year === 2026 && d.series === "F")).toBe(true);
    const nextYear = await makeInvoice(customerA, "2027-01-01T00:00:00.000Z");
    const issuedNextYear = await issueDocument(ctxA, nextYear.id);
    expect(issuedNextYear).toMatchObject({ year: 2027, number: 1, series: "F" });
  });

  it("enforces the five-invoice Free quota under concurrent emissions", async () => {
    const issueDate = new Date().toISOString();
    const drafts = await Promise.all(Array.from({ length: 6 }, () => createDocument(ctxA, "INVOICE", { customerId: customerA, issueDate, currency: "EUR", lines: [{ description: "Work", quantity: "1", unitPriceCents: 100, taxPercentage: "0" }] })));
    const results = await Promise.allSettled(drafts.map((draft) => issueDocument(ctxA, draft.id)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(5);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: expect.objectContaining({ message: "PLAN_LIMIT_REACHED" }) });
    expect(await prisma.document.count({ where: { organizationId: orgA, type: "INVOICE", issuedAt: { not: null } } })).toBe(5);
  });

  it("rejects the sixth Free invoice after five invoices have been issued", async () => {
    const issueDate = new Date().toISOString();
    const drafts = await Promise.all(Array.from({ length: 5 }, () => createDocument(ctxA, "INVOICE", { customerId: customerA, issueDate, currency: "EUR", lines: [{ description: "Work", quantity: "1", unitPriceCents: 100, taxPercentage: "0" }] })));
    for (const draft of drafts) await issueDocument(ctxA, draft.id);
    const sixth = await createDocument(ctxA, "INVOICE", { customerId: customerA, issueDate, currency: "EUR", lines: [{ description: "Work", quantity: "1", unitPriceCents: 100, taxPercentage: "0" }] });
    await expect(issueDocument(ctxA, sixth.id)).rejects.toThrow("PLAN_LIMIT_REACHED");
    await expect(prisma.document.count({ where: { organizationId: orgA, type: "INVOICE", issuedAt: { not: null } } })).resolves.toBe(5);
  });

  it("allows only one of two simultaneous invoice emissions on distinct PostgreSQL connections when four Free invoices already exist", async () => {
    const issueDate = new Date().toISOString();
    const firstFour = await Promise.all(Array.from({ length: 4 }, () => createDocument(ctxA, "INVOICE", { customerId: customerA, issueDate, currency: "EUR", lines: [{ description: "Work", quantity: "1", unitPriceCents: 100, taxPercentage: "0" }] })));
    for (const draft of firstFour) await issueDocument(ctxA, draft.id);
    const finalTwo = await Promise.all(Array.from({ length: 2 }, () => createDocument(ctxA, "INVOICE", { customerId: customerA, issueDate, currency: "EUR", lines: [{ description: "Work", quantity: "1", unitPriceCents: 100, taxPercentage: "0" }] })));
    const baseUrl = process.env.DATABASE_URL!;
    const separator = baseUrl.includes("?") ? "&" : "?";
    const connectionA = new PrismaClient({ datasources: { db: { url: `${baseUrl}${separator}connection_limit=1` } } });
    const connectionB = new PrismaClient({ datasources: { db: { url: `${baseUrl}${separator}connection_limit=1` } } });
    try {
      const [pidA, pidB] = await Promise.all([
        connectionA.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`,
        connectionB.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`,
      ]);
      expect(pidA[0]?.pid).not.toBe(pidB[0]?.pid);
      const results = await Promise.allSettled([
        issueDocument(ctxA, finalTwo[0].id, connectionA),
        issueDocument(ctxA, finalTwo[1].id, connectionB),
      ]);
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
      expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: expect.objectContaining({ message: "PLAN_LIMIT_REACHED" }) });
      await expect(prisma.document.count({ where: { organizationId: orgA, type: "INVOICE", issuedAt: { not: null } } })).resolves.toBe(5);
    } finally {
      await Promise.all([connectionA.$disconnect(), connectionB.$disconnect()]);
    }
  });

  it("counts canceled invoices against the Free monthly quota", async () => {
    const issueDate = new Date().toISOString();
    const drafts = await Promise.all(Array.from({ length: 5 }, () => createDocument(ctxA, "INVOICE", { customerId: customerA, issueDate, currency: "EUR", lines: [{ description: "Work", quantity: "1", unitPriceCents: 100, taxPercentage: "0" }] })));
    const issued = [];
    for (const draft of drafts) issued.push(await issueDocument(ctxA, draft.id));
    const firstIssued = issued[0];
    if (!firstIssued) throw new Error("EXPECTED_ISSUED_INVOICE");
    await cancelIssuedInvoice(ctxA, firstIssued.id);
    const sixth = await createDocument(ctxA, "INVOICE", { customerId: customerA, issueDate, currency: "EUR", lines: [{ description: "Work", quantity: "1", unitPriceCents: 100, taxPercentage: "0" }] });
    await expect(issueDocument(ctxA, sixth.id)).rejects.toThrow("PLAN_LIMIT_REACHED");
  });

  it("uses Stripe status and period end to calculate the effective plan", () => {
    const now = new Date("2026-11-25T12:00:00.000Z");
    const stripePriceId = "price_pro_test";
    expect(getEffectivePlan({ stripeStatus: "active", stripePriceId, cancelAtPeriodEnd: false, currentPeriodEnd: null }, now)).toBe("PRO");
    expect(getEffectivePlan({ stripeStatus: "past_due", stripePriceId, cancelAtPeriodEnd: false, currentPeriodEnd: null }, now)).toBe("PRO");
    expect(getEffectivePlan({ stripeStatus: "unpaid", stripePriceId, cancelAtPeriodEnd: false, currentPeriodEnd: null }, now)).toBe("FREE");
    expect(getEffectivePlan({ stripeStatus: "active", stripePriceId, cancelAtPeriodEnd: true, currentPeriodEnd: new Date("2026-11-26T00:00:00.000Z") }, now)).toBe("PRO");
    expect(getEffectivePlan({ stripeStatus: "active", stripePriceId, cancelAtPeriodEnd: true, currentPeriodEnd: new Date("2026-11-24T00:00:00.000Z") }, now)).toBe("FREE");
    expect(getEffectivePlan({ stripeStatus: "active", stripePriceId: "price_wrong", cancelAtPeriodEnd: false, currentPeriodEnd: null }, now)).toBe("FREE");
  });

  it("serializes membership creation and enforces the effective plan member limit", async () => {
    const suffix = Date.now().toString();
    const secondUser = await prisma.user.create({ data: { id: "member-" + suffix, name: "Second member", email: "member-" + suffix + "@example.test" } });
    await expect(prisma.$transaction((tx) => createMembershipWithinTransaction(tx, { organizationId: orgA, userId: secondUser.id }))).rejects.toThrow("MEMBER_LIMIT_REACHED");
    await prisma.subscription.create({ data: { organizationId: orgA, stripeStatus: "active", stripePriceId: "price_pro_test" } });
    const additionalUsers = await Promise.all(Array.from({ length: 4 }, async (_, index) => prisma.user.create({ data: { id: "pro-member-" + index + "-" + suffix, name: "Pro member " + index, email: "pro-member-" + index + "-" + suffix + "@example.test" } })));
    for (const user of additionalUsers) await prisma.$transaction((tx) => createMembershipWithinTransaction(tx, { organizationId: orgA, userId: user.id }));
    const sixthUser = await prisma.user.create({ data: { id: "sixth-" + suffix, name: "Sixth", email: "sixth-" + suffix + "@example.test" } });
    await expect(prisma.$transaction((tx) => createMembershipWithinTransaction(tx, { organizationId: orgA, userId: sixthUser.id }))).rejects.toThrow("MEMBER_LIMIT_REACHED");
  });

  it("does not remove existing members after a Pro subscription falls back to Free", async () => {
    const suffix = Date.now().toString();
    await prisma.subscription.create({ data: { organizationId: orgA, stripeStatus: "active", stripePriceId: "price_pro_test" } });
    const users = await Promise.all(Array.from({ length: 4 }, async (_, index) => prisma.user.create({ data: { id: "downgrade-" + index + "-" + suffix, name: "Downgrade " + index, email: "downgrade-" + index + "-" + suffix + "@example.test" } })));
    for (const user of users) await prisma.$transaction((tx) => createMembershipWithinTransaction(tx, { organizationId: orgA, userId: user.id }));
    await prisma.subscription.update({ where: { organizationId: orgA }, data: { stripeStatus: "unpaid" } });
    expect(await prisma.membership.count({ where: { organizationId: orgA } })).toBe(5);
    const sixth = await prisma.user.create({ data: { id: "downgrade-sixth-" + suffix, name: "Sixth", email: "downgrade-sixth-" + suffix + "@example.test" } });
    await expect(prisma.$transaction((tx) => createMembershipWithinTransaction(tx, { organizationId: orgA, userId: sixth.id }))).rejects.toThrow("MEMBER_LIMIT_REACHED");
    expect(await prisma.membership.count({ where: { organizationId: orgA } })).toBe(5);
  });

  it("rejects edits and deletion after an invoice is issued", async () => {
    const draft = await createDocument(ctxA, "INVOICE", { customerId: customerA, issueDate: "2026-11-25T00:00:00.000Z", currency: "EUR", lines: [{ description: "Work", quantity: "1", unitPriceCents: 100, taxPercentage: "0" }] });
    await issueDocument(ctxA, draft.id);
    await expect(updateDraftDocument(ctxA, draft.id, { notes: "Change" })).rejects.toThrow("DOCUMENT_IMMUTABLE");
    await expect(deleteDraftDocument(ctxA, draft.id)).resolves.toBe(false);
  });

  it("converts an accepted quote only once", async () => {
    const quote = await createDocument(ctxA, "QUOTE", { customerId: customerA, issueDate: "2026-11-25T00:00:00.000Z", currency: "EUR", lines: [{ description: "Design", quantity: "2", unitPriceCents: 500, taxPercentage: "21" }] });
    const sentQuote = await issueDocument(ctxA, quote.id);
    expect(sentQuote).toMatchObject({ status: "SENT", series: "P", number: 1, documentNumber: "P-2026-0001" });
    await transitionQuote(ctxA, quote.id, "ACCEPTED");
    const invoice = await convertAcceptedQuote(ctxA, quote.id);
    expect(invoice).toMatchObject({ type: "INVOICE", status: "DRAFT", sourceQuoteId: quote.id, subtotalCents: 1000 });
    await expect(convertAcceptedQuote(ctxA, quote.id)).rejects.toThrow();
  });
});
