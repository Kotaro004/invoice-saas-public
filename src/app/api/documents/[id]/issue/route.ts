import { NextResponse } from "next/server";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";
import { issueDocument } from "@/lib/billing/document-service";
type Ctx = { params: Promise<{ id: string }> };
export async function POST(_r: Request, c: Ctx) { try { const ctx = await requireOrganizationContext(); const { id } = await c.params; const doc = await issueDocument(ctx, id); return doc ? NextResponse.json({ document: doc }) : NextResponse.json({ error: "Document not found." }, { status: 404 }); } catch (e) { if (e instanceof Error && e.message === "INVALID_DOCUMENT_TRANSITION") return NextResponse.json({ error: "Document cannot be issued from its current state." }, { status: 409 }); if (e instanceof Error && e.message === "PLAN_LIMIT_REACHED") return NextResponse.json({ error: "Monthly invoice limit reached for the Free plan.", code: "PLAN_LIMIT_REACHED", limit: 5 }, { status: 409 }); return tenantErrorResponse(e); } }
