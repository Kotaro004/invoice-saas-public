import { Prisma } from "@prisma/client";
import type Stripe from "stripe";
import { prisma } from "@/lib/prisma";

type SupportedEvent =
  | "checkout.session.completed"
  | "customer.subscription.created"
  | "customer.subscription.updated"
  | "customer.subscription.deleted"
  | "invoice.payment_failed"
  | "invoice.payment_succeeded"
  | "invoice.paid";

function isSupportedEvent(type: string): type is SupportedEvent {
  return type === "checkout.session.completed"
    || type === "customer.subscription.created"
    || type === "customer.subscription.updated"
    || type === "customer.subscription.deleted"
    || type === "invoice.payment_failed"
    || type === "invoice.payment_succeeded"
    || type === "invoice.paid";
}

function readSubscriptionId(event: Stripe.Event): string | null {
  const object = event.data.object as unknown as Record<string, unknown>;
  if (event.type.startsWith("customer.subscription.")) {
    return typeof object.id === "string" ? object.id : null;
  }
  if (event.type === "checkout.session.completed") {
    const subscription = object.subscription;
    if (typeof subscription === "string") return subscription;
    if (subscription && typeof subscription === "object" && "id" in subscription && typeof subscription.id === "string") return subscription.id;
    return null;
  }
  const parent = object.parent as { subscription_details?: { subscription?: string | { id?: string } | null } } | null;
  const subscription = parent?.subscription_details?.subscription;
  if (typeof subscription === "string") return subscription;
  if (subscription && typeof subscription.id === "string") return subscription.id;
  return null;
}

function readCustomerId(event: Stripe.Event): string | null {
  const customer = (event.data.object as unknown as Record<string, unknown>).customer;
  if (typeof customer === "string") return customer;
  if (customer && typeof customer === "object" && "id" in customer && typeof customer.id === "string") return customer.id;
  return null;
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export async function processStripeWebhook(event: Stripe.Event, stripe: Stripe) {
  if (!isSupportedEvent(event.type)) return { received: true, ignored: true };
  const subscriptionId = readSubscriptionId(event);
  const customerId = readCustomerId(event);

  try {
    await prisma.$transaction(async (tx) => {
      await tx.billingEvent.create({
        data: {
          stripeEventId: event.id,
          eventType: event.type,
          stripeCreatedAt: new Date(event.created * 1000),
        },
      });

      if (!subscriptionId) return;

      if (!customerId) return;
      // Lock by the signed event customer before fetching current Stripe state.
      // This serializes deliveries for the organization and prevents stale snapshots from winning.
      const stored = await tx.subscription.findUnique({
        where: { stripeCustomerId: customerId },
        select: { id: true, organizationId: true, stripeCustomerId: true },
      });
      if (!stored) return;

      await tx.$queryRaw`SELECT "id" FROM "Subscription" WHERE "id"=${stored.id} FOR UPDATE`;

      const current = await stripe.subscriptions.retrieve(subscriptionId);
      const currentCustomerId = typeof current.customer === "string" ? current.customer : current.customer.id;
      if (currentCustomerId !== stored.stripeCustomerId || current.metadata.organizationId !== stored.organizationId) {
        throw new Error("STRIPE_SUBSCRIPTION_TENANT_MISMATCH");
      }

      const configuredPriceId = process.env.STRIPE_PRO_PRICE_ID;
      const item = current.items.data.find((candidate) => !configuredPriceId || candidate.price.id === configuredPriceId);
      if (!item) throw new Error("STRIPE_SUBSCRIPTION_PRICE_MISMATCH");

      await tx.subscription.update({
        where: { id: stored.id },
        data: {
          stripeSubscriptionId: current.id,
          stripeStatus: current.status,
          stripePriceId: item.price.id,
          currentPeriodStart: new Date(item.current_period_start * 1000),
          currentPeriodEnd: new Date(item.current_period_end * 1000),
          cancelAtPeriodEnd: current.cancel_at_period_end,
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 20_000, maxWait: 10_000 });
    return { received: true, duplicate: false };
  } catch (error) {
    if (isUniqueConstraintError(error)) return { received: true, duplicate: true };
    throw error;
  }
}
