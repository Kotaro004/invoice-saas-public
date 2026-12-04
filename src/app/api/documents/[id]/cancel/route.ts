import { NextResponse } from "next/server";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";
import { cancelIssuedInvoice } from "@/lib/billing/document-service";
type Ctx = { params: Promise<{ id: string }> };
export async function POST(_r: Request, c: Ctx) { try { const ctx = await requireOrganizationContext(); const { id } = await c.params; const ok = await cancelIssuedInvoice(ctx, id); return ok ? NextResponse.json({ success: true, status: "CANCELLED" }) : NextResponse.json({ error: "Only issued invoices can be cancelled." }, { status: 409 }); } catch (e) { return tenantErrorResponse(e); } }
