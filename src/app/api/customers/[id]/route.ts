import { NextResponse } from "next/server";
import { customerSchema } from "@/lib/customers/customer-schema";
import { deleteCustomer, getCustomer, updateCustomer } from "@/lib/customers/customer-service";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";

type RouteContext = { params: Promise<{ id: string }> };

function isCustomerReferenced(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2003";
}

export async function GET(_request: Request, route: RouteContext) {
  try {
    const context = await requireOrganizationContext();
    const { id } = await route.params;
    const customer = await getCustomer(context, id);
    return customer
      ? NextResponse.json({ customer })
      : NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
  } catch (error) {
    return tenantErrorResponse(error);
  }
}

export async function PATCH(request: Request, route: RouteContext) {
  try {
    const context = await requireOrganizationContext();
    const { id } = await route.params;
    const body: unknown = await request.json();
    const parsed = customerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos de cliente no válidos.", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }
    const updated = await updateCustomer(context, id, parsed.data);
    return updated
      ? NextResponse.json({ success: true })
      : NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "El cuerpo JSON no es válido." }, { status: 400 });
    }
    return tenantErrorResponse(error);
  }
}

export async function DELETE(_request: Request, route: RouteContext) {
  try {
    const context = await requireOrganizationContext();
    const { id } = await route.params;
    const deleted = await deleteCustomer(context, id);
    return deleted
      ? NextResponse.json({ success: true })
      : NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
  } catch (error) {
    if (isCustomerReferenced(error)) {
      return NextResponse.json(
        { error: "No se puede eliminar un cliente asociado a documentos." },
        { status: 409 },
      );
    }
    return tenantErrorResponse(error);
  }
}
