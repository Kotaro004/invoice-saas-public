import { NextResponse } from "next/server";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";
import { generateDocumentPdf, readDocumentPdf } from "@/lib/billing/document-pdf-service";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const organization = await requireOrganizationContext();
    const { id } = await context.params;
    await generateDocumentPdf(organization.organizationId, id);
    const contents = await readDocumentPdf(organization.organizationId, id);
    if (!contents) return NextResponse.json({ error: "PDF no disponible." }, { status: 404 });
    return new NextResponse(new Uint8Array(contents), {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="document-${id}.pdf"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "DOCUMENT_NOT_FOUND") {
      return NextResponse.json({ error: "Documento no encontrado." }, { status: 404 });
    }
    if (error instanceof Error && error.message === "DOCUMENT_NOT_ISSUED") {
      return NextResponse.json({ error: "Solo se pueden descargar documentos emitidos." }, { status: 409 });
    }
    return tenantErrorResponse(error);
  }
}
