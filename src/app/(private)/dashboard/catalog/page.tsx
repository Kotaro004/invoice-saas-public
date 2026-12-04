import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CatalogManager } from "@/components/catalog-manager";
import { getActiveOrganizationMembership } from "@/lib/tenancy/active-organization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function CatalogPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email) redirect("/");
  const { membership } = await getActiveOrganizationMembership(session.user.id);
  if (!membership) redirect("/");

  const [products, taxRates] = await Promise.all([
    prisma.product.findMany({
      where: { organizationId: membership.organizationId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, description: true, unitPriceCents: true, taxRateId: true, isActive: true },
    }),
    prisma.taxRate.findMany({
      where: { organizationId: membership.organizationId },
      orderBy: { percentage: "desc" },
      select: { id: true, name: true, percentage: true, isActive: true },
    }),
  ]);

  return (
    <CatalogManager
      organizationId={membership.organizationId}
      initialProducts={products}
      initialTaxRates={taxRates.map((tax) => ({
        id: tax.id,
        name: tax.name,
        percentage: tax.percentage.toString(),
        isActive: tax.isActive,
      }))}
    />
  );
}
