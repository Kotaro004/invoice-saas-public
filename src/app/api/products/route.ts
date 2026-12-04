import { NextResponse } from "next/server";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";
import { productSchema } from "@/lib/billing/schemas";
import { createProduct, listProducts } from "@/lib/billing/catalog-service";
export async function GET() { try { const ctx = await requireOrganizationContext(); return NextResponse.json({ products: await listProducts(ctx) }); } catch (e) { return tenantErrorResponse(e); } }
export async function POST(req: Request) { try { const ctx = await requireOrganizationContext(); const parsed = productSchema.safeParse(await req.json()); if (!parsed.success) return NextResponse.json({ error: "Invalid product data.", details: parsed.error.flatten().fieldErrors }, { status: 400 }); return NextResponse.json({ product: await createProduct(ctx, parsed.data) }, { status: 201 }); } catch (e) { if (e instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); if (e instanceof Error && e.message === "TAX_RATE_NOT_FOUND") return NextResponse.json({ error: "Tax rate not found." }, { status: 404 }); return tenantErrorResponse(e); } }
