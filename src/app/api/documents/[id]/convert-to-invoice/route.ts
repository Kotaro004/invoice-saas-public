import { NextResponse } from "next/server";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";
import { convertAcceptedQuote } from "@/lib/billing/document-service";
type Ctx = { params: Promise<{ id: string }> };
export async function POST(_r: Request, c: Ctx) { try { const ctx = await requireOrganizationContext(); const { id } = await c.params; const invoice = await convertAcceptedQuote(ctx, id); return invoice ? NextResponse.json({ document: invoice }, { status: 201 }) : NextResponse.json({ error: "Quote not found." }, { status: 404 }); } catch (e) { if (e instanceof Error && (e.message === "QUOTE_NOT_ACCEPTED" || e.message.includes("Unique constraint"))) return NextResponse.json({ error: "Quote is not accepted or has already been converted." }, { status: 409 }); return tenantErrorResponse(e); } }
