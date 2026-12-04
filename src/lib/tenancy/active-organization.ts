import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

export const ACTIVE_ORGANIZATION_COOKIE = "invoice_saas_active_organization";

export async function getUserOrganizations(userId: string) {
  return prisma.membership.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { organizationId: "asc" }],
    select: {
      organizationId: true,
      role: true,
      organization: { select: { name: true } },
    },
  });
}

export async function getActiveOrganizationMembership(userId: string) {
  const memberships = await getUserOrganizations(userId);
  if (memberships.length === 0) return { membership: null, memberships };
  const cookieStore = await cookies();
  const selectedId = cookieStore.get(ACTIVE_ORGANIZATION_COOKIE)?.value;
  const selected = selectedId ? memberships.find(item => item.organizationId === selectedId) : undefined;
  return { membership: selected ?? memberships[0], memberships };
}
