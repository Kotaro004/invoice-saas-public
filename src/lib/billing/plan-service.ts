import { Prisma, type OrganizationRole } from "@prisma/client";
export type EffectivePlan = "FREE" | "PRO";

export const PLAN_LIMITS = {
  FREE: { invoicesPerMonth: 5, members: 1 },
  PRO: { invoicesPerMonth: Number.POSITIVE_INFINITY, members: 5 },
} as const;

type SubscriptionState = {
  stripeStatus: string;
  stripePriceId?: string | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
};

export function getEffectivePlan(subscription: SubscriptionState | null, now = new Date()): EffectivePlan {
  if (!subscription) return "FREE";
  const configuredPriceId = process.env.STRIPE_PRO_PRICE_ID;
  if (!configuredPriceId || subscription.stripePriceId !== configuredPriceId) return "FREE";
  const statusGrantsPro = subscription.stripeStatus === "active" || subscription.stripeStatus === "past_due";
  if (!statusGrantsPro) return "FREE";
  if (subscription.cancelAtPeriodEnd && (!subscription.currentPeriodEnd || now >= subscription.currentPeriodEnd)) return "FREE";
  return "PRO";
}

export async function getOrganizationPlan(tx: Prisma.TransactionClient, organizationId: string, now = new Date()) {
  const subscription = await tx.subscription.findUnique({
    where: { organizationId },
    select: { stripeStatus: true, stripePriceId: true, currentPeriodEnd: true, cancelAtPeriodEnd: true },
  });
  return getEffectivePlan(subscription, now);
}

export async function createMembershipWithinTransaction(
  tx: Prisma.TransactionClient,
  input: { organizationId: string; userId: string; role?: OrganizationRole },
) {
  await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${input.organizationId} FOR UPDATE`;
  const plan = await getOrganizationPlan(tx, input.organizationId);
  const memberCount = await tx.membership.count({ where: { organizationId: input.organizationId } });
  if (memberCount >= PLAN_LIMITS[plan].members) throw new Error("MEMBER_LIMIT_REACHED");
  return tx.membership.create({
    data: { organizationId: input.organizationId, userId: input.userId, role: input.role ?? "MEMBER" },
  });
}
