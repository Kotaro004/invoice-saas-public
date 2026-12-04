import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getEffectivePlan } from "@/lib/billing/plan-service";
import { getActiveOrganizationMembership } from "@/lib/tenancy/active-organization";
import { AppShell } from "@/components/app-shell";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email) redirect("/");

  const { membership, memberships } = await getActiveOrganizationMembership(session.user.id);
  const subscription = membership
    ? await prisma.subscription.findUnique({
        where: { organizationId: membership.organizationId },
        select: { stripeStatus: true, stripePriceId: true, currentPeriodEnd: true, cancelAtPeriodEnd: true, stripeCustomerId: true },
      })
    : null;

  return (
    <AppShell
      userEmail={session.user.email}
      organizations={memberships}
      activeOrganizationId={membership?.organizationId ?? null}
      role={membership?.role ?? null}
      plan={getEffectivePlan(subscription)}
    >
      {children}
    </AppShell>
  );
}
