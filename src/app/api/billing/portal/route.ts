import { NextResponse } from "next/server";
import { createCustomerPortalSession } from "@/lib/billing/stripe-service";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";

export const runtime = "nodejs";

export async function POST() {
  try {
    const context = await requireOrganizationContext("ADMIN");
    return NextResponse.json(await createCustomerPortalSession(context));
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "STRIPE_CUSTOMER_NOT_FOUND") return NextResponse.json({ error: "No Stripe customer is registered for this organization." }, { status: 404 });
      if (error.message === "STRIPE_TEST_KEY_REQUIRED") return NextResponse.json({ error: "Billing is not configured for test mode." }, { status: 503 });
      if (error.message === "BILLING_APP_URL_MUST_USE_HTTPS") return NextResponse.json({ error: "Billing return URL must use HTTPS." }, { status: 503 });
    }
    return tenantErrorResponse(error);
  }
}
