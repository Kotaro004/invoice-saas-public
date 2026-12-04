import { NextResponse } from "next/server";
import { customerSchema } from "@/lib/customers/customer-schema";
import { createCustomer, listCustomers } from "@/lib/customers/customer-service";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";

export async function GET() {
  try {
    const context = await requireOrganizationContext();
    const customers = await listCustomers(context);
    return NextResponse.json({ customers });
  } catch (error) {
    return tenantErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const context = await requireOrganizationContext();
    const body: unknown = await request.json();
    const parsed = customerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos de cliente no válidos.", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }
    const customer = await createCustomer(context, parsed.data);
    return NextResponse.json({ customer }, { status: 201 });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "El cuerpo JSON no es válido." }, { status: 400 });
    }
    return tenantErrorResponse(error);
  }
}
