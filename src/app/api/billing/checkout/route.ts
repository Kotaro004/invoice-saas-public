import { NextResponse } from "next/server";
import { createCheckoutSession } from "@/lib/billing/stripe-service";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";

export const runtime = "nodejs";

export async function POST() {
  try {
    const context = await requireOrganizationContext("ADMIN");
    return NextResponse.json(await createCheckoutSession(context));
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "SUBSCRIPTION_ALREADY_EXISTS") return NextResponse.json({ error: "This organization already has an active or pending subscription." }, { status: 409 });
      if (error.message === "STRIPE_TEST_KEY_REQUIRED" || error.message === "STRIPE_PRO_PRICE_ID_REQUIRED") return NextResponse.json({ error: "Billing is not configured for test mode." }, { status: 503 });
      if (error.message === "BILLING_APP_URL_MUST_USE_HTTPS") return NextResponse.json({ error: "Billing return URL must use HTTPS." }, { status: 503 });
    }
    return tenantErrorResponse(error);
  }
}
