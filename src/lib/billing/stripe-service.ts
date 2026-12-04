import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { OrganizationContext } from "@/lib/tenancy/organization-context";
import { getBillingUrls, getStripe } from "@/lib/stripe";

const ACTIVE_CHECKOUT_STATUSES = new Set(["active", "past_due", "trialing", "incomplete", "paused"]);

export async function createCheckoutSession(context: OrganizationContext) {
  const stripe = getStripe();
  const priceId = process.env.STRIPE_PRO_PRICE_ID;
  if (!priceId || !priceId.startsWith("price_")) throw new Error("STRIPE_PRO_PRICE_ID_REQUIRED");
  const price = await stripe.prices.retrieve(priceId);
  if (!price.active || price.currency !== "eur" || !price.recurring || !["month", "year"].includes(price.recurring.interval) || price.recurring.interval_count !== 1) {
    throw new Error("STRIPE_PRO_PRICE_CONFIGURATION_INVALID");
  }

  const [organization, adminUser] = await Promise.all([
    prisma.organization.findUnique({ where: { id: context.organizationId }, select: { id: true, name: true } }),
    prisma.user.findUnique({ where: { id: context.userId }, select: { email: true, name: true } }),
  ]);
  if (!organization || !adminUser) throw new Error("BILLING_ACCOUNT_NOT_FOUND");

  const urls = getBillingUrls();

  // A transaction-scoped advisory lock serializes checkout creation for this tenant.
  // The lock is released on commit/rollback, so concurrent requests cannot create
  // parallel subscriptions while later legitimate checkout attempts get fresh keys.
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${organization.id}))`;

    let stored = await tx.subscription.findUnique({
      where: { organizationId: organization.id },
      select: { stripeCustomerId: true },
    });
    let customerId = stored?.stripeCustomerId;

    if (!customerId) {
      const customer = await stripe.customers.create(
        {
          name: organization.name,
          email: adminUser.email,
          metadata: { organizationId: organization.id, app: "invoice-saas" },
        },
        { idempotencyKey: `invoice-saas-customer-${organization.id}` },
      );
      stored = await tx.subscription.upsert({
        where: { organizationId: organization.id },
        create: { organizationId: organization.id, stripeCustomerId: customer.id },
        update: { stripeCustomerId: customer.id },
        select: { stripeCustomerId: true },
      });
      customerId = stored.stripeCustomerId;
    }
    if (!customerId) throw new Error("STRIPE_CUSTOMER_PERSISTENCE_FAILED");

    const existing = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
    if (existing.data.some((subscription) => ACTIVE_CHECKOUT_STATUSES.has(subscription.status))) {
      throw new Error("SUBSCRIPTION_ALREADY_EXISTS");
    }

    const session = await stripe.checkout.sessions.create(
      {
        mode: "subscription",
        customer: customerId,
        client_reference_id: organization.id,
        line_items: [{ price: priceId, quantity: 1 }],
        metadata: { organizationId: organization.id },
        subscription_data: { metadata: { organizationId: organization.id } },
        success_url: urls.success,
        cancel_url: urls.cancel,
      },
      { idempotencyKey: `invoice-saas-checkout-${organization.id}-${randomUUID()}` },
    );
    if (!session.url) throw new Error("STRIPE_CHECKOUT_URL_MISSING");
    return { url: session.url };
  }, { timeout: 30_000, maxWait: 10_000 });
}

export async function createCustomerPortalSession(context: OrganizationContext) {
  const stripe = getStripe();
  const subscription = await prisma.subscription.findUnique({
    where: { organizationId: context.organizationId },
    select: { stripeCustomerId: true },
  });
  if (!subscription?.stripeCustomerId) throw new Error("STRIPE_CUSTOMER_NOT_FOUND");
  const session = await stripe.billingPortal.sessions.create({
    customer: subscription.stripeCustomerId,
    return_url: getBillingUrls().portalReturn,
  });
  return { url: session.url };
}
