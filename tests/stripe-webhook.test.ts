import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";

const { getStripeMock } = vi.hoisted(() => ({ getStripeMock: vi.fn() }));
vi.mock("@/lib/stripe", () => ({ getStripe: getStripeMock }));

import { prisma } from "../src/lib/prisma";
import { POST as stripeWebhookPOST } from "../src/app/api/webhooks/stripe/route";
import { getEffectivePlan } from "../src/lib/billing/plan-service";

const webhookSecret = "whsec_" + "test_invoice_saas_webhook_secret";

describe("Stripe webhook HTTP verification and synchronization", () => {
  let organizationId: string;
  let customerId: string;
  let subscriptionId: string;
  let stripe: Stripe;
  let documentId: string;

  beforeAll(async () => { await prisma.$connect(); });
  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    const organization = await prisma.organization.create({ data: { name: `Stripe webhook ${suffix}` } });
    organizationId = organization.id;
    customerId = `cus_test_${suffix.replaceAll("-", "")}`;
    subscriptionId = `sub_test_${suffix.replaceAll("-", "")}`;
    await prisma.subscription.create({
      data: { organizationId, stripeCustomerId: customerId, stripeStatus: "none" },
    });
    const customer = await prisma.customer.create({ data: { organizationId, name: "Retained customer" } });
    const document = await prisma.document.create({
      data: {
        organizationId,
        type: "INVOICE",
        customerId: customer.id,
        customerNameSnapshot: customer.name,
        issuerNameSnapshot: "Test issuer",
        series: "F",
        year: 2026,
        number: 1,
        status: "ISSUED",
        issueDate: new Date("2026-11-25T00:00:00.000Z"),
        issuedAt: new Date("2026-11-25T00:00:00.000Z"),
      },
    });
    documentId = document.id;

    stripe = new Stripe("sk_test_invoice_saas_webhook_tests");
    vi.spyOn(stripe.subscriptions, "retrieve");
    getStripeMock.mockReset();
    getStripeMock.mockReturnValue(stripe);
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", webhookSecret);
    vi.stubEnv("STRIPE_PRO_PRICE_ID", "price_pro_test");
  });
  afterAll(async () => { await prisma.$disconnect(); });

  function subscriptionSnapshot(status: string): Record<string, unknown> {
    return {
      id: subscriptionId,
      object: "subscription",
      customer: customerId,
      status,
      metadata: { organizationId },
      cancel_at_period_end: false,
      items: {
        object: "list",
        data: [{
          id: "si_test",
          object: "subscription_item",
          current_period_start: 1795608000,
          current_period_end: 1798200000,
          price: { id: "price_pro_test", object: "price" },
        }],
      },
    };
  }

  function eventPayload(
    id: string,
    type: string,
    object: Record<string, unknown>,
    created = 1795600000,
  ) {
    return JSON.stringify({
      id,
      object: "event",
      api_version: "2026-11-18.endive",
      created,
      data: { object },
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      type,
    });
  }

  async function sendSignedEvent(rawBody: string) {
    const signature = stripe.webhooks.generateTestHeaderString({
      payload: rawBody,
      secret: webhookSecret,
    });
    return stripeWebhookPOST(new Request("http://localhost/api/webhooks/stripe", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": signature },
      body: rawBody,
    }));
  }

  function mockCurrentStatus(status: string) {
    vi.mocked(stripe.subscriptions.retrieve).mockResolvedValue({
      ...subscriptionSnapshot(status),
      lastResponse: { headers: {}, requestId: "req_test", statusCode: 200, apiVersion: "2026-11-18.endive" },
    } as unknown as Awaited<ReturnType<Stripe["subscriptions"]["retrieve"]>>);
  }

  it("activates Pro for the organization after a verified subscription-created event", async () => {
    mockCurrentStatus("active");
    const body = eventPayload("evt_pro_activated", "customer.subscription.created", subscriptionSnapshot("active"));
    const response = await sendSignedEvent(body);
    expect(response.status).toBe(200);
    const subscription = await prisma.subscription.findUnique({ where: { organizationId } });
    expect(subscription).toMatchObject({ stripeStatus: "active", stripeSubscriptionId: subscriptionId, stripePriceId: "price_pro_test" });
    expect(getEffectivePlan(subscription)).toBe("PRO");
  });

  it("synchronizes a completed Checkout session from its subscription reference", async () => {
    mockCurrentStatus("active");
    const checkoutSession = {
      id: "cs_test_completed",
      object: "checkout.session",
      customer: customerId,
      subscription: subscriptionId,
      metadata: { organizationId },
    };
    const body = eventPayload("evt_checkout_completed", "checkout.session.completed", checkoutSession);
    const response = await sendSignedEvent(body);
    expect(response.status).toBe(200);
    await expect(prisma.subscription.findUnique({ where: { organizationId } }))
      .resolves.toMatchObject({ stripeStatus: "active", stripeSubscriptionId: subscriptionId });
  });

  it("keeps Pro after invoice.payment_failed while Stripe reports past_due", async () => {
    mockCurrentStatus("past_due");
    const invoice = {
      id: "in_payment_failed",
      object: "invoice",
      customer: customerId,
      parent: { type: "subscription_details", subscription_details: { subscription: subscriptionId } },
    };
    const body = eventPayload("evt_payment_failed_past_due", "invoice.payment_failed", invoice);
    const response = await sendSignedEvent(body);
    expect(response.status).toBe(200);
    const subscription = await prisma.subscription.findUnique({ where: { organizationId } });
    expect(subscription?.stripeStatus).toBe("past_due");
    expect(getEffectivePlan(subscription)).toBe("PRO");
  });

  it("synchronizes invoice.paid using the current Stripe subscription state", async () => {
    mockCurrentStatus("active");
    const invoice = {
      id: "in_paid",
      object: "invoice",
      customer: customerId,
      parent: { type: "subscription_details", subscription_details: { subscription: subscriptionId } },
    };
    const body = eventPayload("evt_invoice_paid", "invoice.paid", invoice);
    const response = await sendSignedEvent(body);
    expect(response.status).toBe(200);
    await expect(prisma.subscription.findUnique({ where: { organizationId } }))
      .resolves.toMatchObject({ stripeStatus: "active", stripeSubscriptionId: subscriptionId });
  });

  it.each(["unpaid", "canceled"])("downgrades %s to Free without deleting organization data", async (status) => {
    mockCurrentStatus(status);
    const body = eventPayload(`evt_downgrade_${status}`, "customer.subscription.updated", subscriptionSnapshot(status));
    const response = await sendSignedEvent(body);
    expect(response.status).toBe(200);
    const subscription = await prisma.subscription.findUnique({ where: { organizationId } });
    expect(subscription?.stripeStatus).toBe(status);
    expect(getEffectivePlan(subscription)).toBe("FREE");
    await expect(prisma.customer.findMany({ where: { organizationId } })).resolves.toHaveLength(1);
    await expect(prisma.document.findUnique({ where: { id: documentId } })).resolves.toMatchObject({
      id: documentId,
      organizationId,
      status: "ISSUED",
      number: 1,
    });
  });

  it("processes a duplicate signed event only once", async () => {
    mockCurrentStatus("active");
    const body = eventPayload("evt_duplicate_delivery_signed", "customer.subscription.updated", subscriptionSnapshot("active"));
    const first = await sendSignedEvent(body);
    const second = await sendSignedEvent(body);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    await expect(prisma.billingEvent.count({ where: { stripeEventId: "evt_duplicate_delivery_signed" } })).resolves.toBe(1);
    expect(stripe.subscriptions.retrieve).toHaveBeenCalledTimes(1);
  });

  it("returns 400 for an invalid signature and makes no database changes", async () => {
    const body = eventPayload("evt_invalid_signature", "customer.subscription.updated", subscriptionSnapshot("active"));
    const beforeEvents = await prisma.billingEvent.count();
    const beforeSubscription = await prisma.subscription.findUnique({ where: { organizationId } });
    const response = await stripeWebhookPOST(new Request("http://localhost/api/webhooks/stripe", {
      method: "POST",
      headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=invalid" },
      body,
    }));
    expect(response.status).toBe(400);
    await expect(prisma.billingEvent.count()).resolves.toBe(beforeEvents);
    await expect(prisma.subscription.findUnique({ where: { organizationId } })).resolves.toEqual(beforeSubscription);
    expect(stripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it("does not let an older event snapshot overwrite the current Stripe subscription", async () => {
    mockCurrentStatus("active");
    const staleSnapshot = subscriptionSnapshot("past_due");
    const body = eventPayload("evt_stale_snapshot_signed", "customer.subscription.updated", staleSnapshot, 1795590000);
    const response = await sendSignedEvent(body);
    expect(response.status).toBe(200);
    await expect(prisma.subscription.findUnique({ where: { organizationId } }))
      .resolves.toMatchObject({ stripeStatus: "active", stripeSubscriptionId: subscriptionId });
  });

  it("rolls back the BillingEvent when Stripe state retrieval fails so delivery can retry", async () => {
    vi.mocked(stripe.subscriptions.retrieve).mockRejectedValue(new Error("Stripe temporarily unavailable"));
    const body = eventPayload("evt_retry_after_failure_signed", "customer.subscription.updated", subscriptionSnapshot("active"));
    const response = await sendSignedEvent(body);
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      error: "Webhook processing failed. Stripe should retry delivery.",
      eventId: "evt_retry_after_failure_signed",
      eventType: "customer.subscription.updated",
    });
    await expect(prisma.billingEvent.findUnique({ where: { stripeEventId: "evt_retry_after_failure_signed" } })).resolves.toBeNull();
  });
});
