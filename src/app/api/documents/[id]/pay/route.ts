import { NextResponse } from "next/server";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";
import { markInvoicePaid } from "@/lib/billing/document-service";
type Ctx = { params: Promise<{ id: string }> };
export async function POST(_r: Request, c: Ctx) { try { const ctx = await requireOrganizationContext(); const { id } = await c.params; const ok = await markInvoicePaid(ctx, id); return ok ? NextResponse.json({ success: true, status: "PAID" }) : NextResponse.json({ error: "Only issued invoices can be marked as paid." }, { status: 409 }); } catch (e) { return tenantErrorResponse(e); } }
