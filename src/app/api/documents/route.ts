import { NextResponse } from "next/server";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";
import { documentSchema } from "@/lib/billing/schemas";
import { createDocument, listDocuments } from "@/lib/billing/document-service";
export async function GET() { try { const ctx = await requireOrganizationContext(); return NextResponse.json({ documents: await listDocuments(ctx) }); } catch (e) { return tenantErrorResponse(e); } }
export async function POST(req: Request) { try { const ctx = await requireOrganizationContext(); const parsed = documentSchema.safeParse(await req.json()); if (!parsed.success) return NextResponse.json({ error: "Invalid document data.", details: parsed.error.flatten().fieldErrors }, { status: 400 }); const { type, ...data } = parsed.data; return NextResponse.json({ document: await createDocument(ctx, type, data) }, { status: 201 }); } catch (e) { if (e instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    if (e instanceof RangeError) return NextResponse.json({ error: "Document amount exceeds the supported limit." }, { status: 400 }); if (e instanceof Error && e.message === "CUSTOMER_NOT_FOUND") return NextResponse.json({ error: "Customer not found." }, { status: 404 }); return tenantErrorResponse(e); } }
