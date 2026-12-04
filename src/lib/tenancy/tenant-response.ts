import { NextResponse } from "next/server";
import { TenantAccessError } from "@/lib/tenancy/organization-context";

export function tenantErrorResponse(error: unknown): NextResponse {
  if (error instanceof TenantAccessError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("Unexpected tenant API error:", error);
  return NextResponse.json({ error: "Error interno del servidor." }, { status: 500 });
}
