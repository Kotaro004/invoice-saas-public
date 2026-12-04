import { NextResponse } from "next/server";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";
import { taxRateSchema } from "@/lib/billing/schemas";
import { createTaxRate, listTaxRates } from "@/lib/billing/catalog-service";
function isUniqueConflict(error: unknown) { return typeof error === "object" && error !== null && "code" in error && error.code === "P2002"; }
export async function GET() { try { const ctx = await requireOrganizationContext(); return NextResponse.json({ taxRates: await listTaxRates(ctx) }); } catch (e) { return tenantErrorResponse(e); } }
export async function POST(req: Request) { try { const ctx = await requireOrganizationContext(); const parsed = taxRateSchema.safeParse(await req.json()); if (!parsed.success) return NextResponse.json({ error: "Invalid tax rate data.", details: parsed.error.flatten().fieldErrors }, { status: 400 }); return NextResponse.json({ taxRate: await createTaxRate(ctx, parsed.data) }, { status: 201 }); } catch (e) { if (e instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); if (isUniqueConflict(e)) return NextResponse.json({ error: "A tax rate with this name already exists in the organization." }, { status: 409 }); return tenantErrorResponse(e); } }
