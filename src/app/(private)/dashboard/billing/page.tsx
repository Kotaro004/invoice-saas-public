import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getEffectivePlan } from "@/lib/billing/plan-service";
import { BillingSettings } from "@/components/billing-settings";
import { getActiveOrganizationMembership } from "@/lib/tenancy/active-organization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function BillingPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.email) redirect("/");
  const { membership } = await getActiveOrganizationMembership(session.user.id);
  if (!membership) redirect("/");
  const [organization, subscription] = await Promise.all([
    prisma.organization.findUnique({ where: { id: membership.organizationId }, select: { name: true } }),
    prisma.subscription.findUnique({
      where: { organizationId: membership.organizationId },
      select: { stripeStatus: true, stripePriceId: true, currentPeriodEnd: true, cancelAtPeriodEnd: true, stripeCustomerId: true },
    }),
  ]);
  if (!organization) redirect("/");
  const plan = getEffectivePlan(subscription);

  return (
    <BillingSettings
      organizationId={membership.organizationId}
      organizationName={organization.name}
      role={membership.role}
      plan={plan}
      stripeStatus={subscription?.stripeStatus ?? "none"}
      periodEnd={subscription?.currentPeriodEnd?.toISOString() ?? null}
      cancelAtPeriodEnd={subscription?.cancelAtPeriodEnd ?? false}
      hasStripeCustomer={Boolean(subscription?.stripeCustomerId)}
    />
  );
}
