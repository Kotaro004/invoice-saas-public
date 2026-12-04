import { NextResponse } from "next/server";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";
import { transitionQuote } from "@/lib/billing/document-service";
type Ctx = { params: Promise<{ id: string }> };
export async function POST(_r: Request, c: Ctx) { try { const ctx = await requireOrganizationContext(); const { id } = await c.params; const ok = await transitionQuote(ctx, id, "REJECTED"); return ok ? NextResponse.json({ success: true, status: "REJECTED" }) : NextResponse.json({ error: "Only sent quotes can be rejected." }, { status: 409 }); } catch (e) { return tenantErrorResponse(e); } }
