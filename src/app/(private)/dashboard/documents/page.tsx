import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { listDocuments } from "@/lib/billing/document-service";
import { DocumentsManager, type DocumentView } from "@/components/documents-manager";
import { getActiveOrganizationMembership } from "@/lib/tenancy/active-organization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { new: newType } = await searchParams;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email) redirect("/");
  const { membership } = await getActiveOrganizationMembership(session.user.id);
  if (!membership) redirect("/");

  const [documents, customers, products, taxRates] = await Promise.all([
    listDocuments({ ...membership, userId: session.user.id }),
    prisma.customer.findMany({
      where: { organizationId: membership.organizationId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true },
    }),
    prisma.product.findMany({
      where: { organizationId: membership.organizationId, isActive: true },
      include: { taxRate: { select: { percentage: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.taxRate.findMany({
      where: { organizationId: membership.organizationId, isActive: true },
      orderBy: { percentage: "desc" },
      select: { id: true, name: true, percentage: true },
    }),
  ]);

  const initialDocuments: DocumentView[] = documents.map((doc) => ({
    id: doc.id,
    type: doc.type,
    status: doc.status,
    documentNumber: doc.documentNumber,
    customerId: doc.customerId,
    customerNameSnapshot: doc.customerNameSnapshot,
    customerEmailSnapshot: doc.customerEmailSnapshot,
    issueDate: doc.issueDate.toISOString(),
    dueDate: doc.dueDate?.toISOString() ?? null,
    currency: doc.currency,
    notes: doc.notes,
    subtotalCents: doc.subtotalCents,
    taxTotalCents: doc.taxTotalCents,
    totalCents: doc.totalCents,
    createdAt: doc.createdAt.toISOString(),
    lines: doc.lines.map((line) => ({
      description: line.description,
      quantity: line.quantity.toString(),
      unitPriceCents: line.unitPriceCents,
      taxPercentage: line.taxPercentage.toString(),
    })),
  }));

  return (
    <DocumentsManager
      organizationId={membership.organizationId}
      initialDocuments={initialDocuments}
      initialCreateType={newType === "INVOICE" || newType === "QUOTE" ? newType : undefined}
      customers={customers}
      products={products.map((product) => ({
        id: product.id,
        name: product.name,
        unitPriceCents: product.unitPriceCents,
        taxRateId: product.taxRateId,
        taxPercentage: product.taxRate?.percentage.toString() ?? "0",
      }))}
      taxRates={taxRates.map((tax) => ({ id: tax.id, name: tax.name, percentage: tax.percentage.toString() }))}
    />
  );
}
