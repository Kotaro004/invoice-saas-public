import { NextResponse } from "next/server";
import { getStripe } from "@/lib/stripe";
import { processStripeWebhook } from "@/lib/billing/stripe-webhook-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !secret || !secret.startsWith("whsec_")) {
    return NextResponse.json({ error: "Webhook signature configuration is missing." }, { status: 400 });
  }

  let event;
  try {
    const rawBody = await request.text();
    event = getStripe().webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid Stripe webhook signature or payload." }, { status: 400 });
  }

  try {
    const result = await processStripeWebhook(event, getStripe());
    return NextResponse.json(result, { status: 200 });
  } catch {
    console.error("Stripe webhook processing failed", {
      eventId: event.id,
      eventType: event.type,
    });
    return NextResponse.json({
      error: "Webhook processing failed. Stripe should retry delivery.",
      eventId: event.id,
      eventType: event.type,
    }, { status: 500 });
  }
}
