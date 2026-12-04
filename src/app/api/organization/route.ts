import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";

const organizationSchema = z.object({
  name: z.string().trim().min(2).max(120),
}).strict();

export async function PATCH(request: Request) {
  try {
    const context = await requireOrganizationContext("ADMIN");
    const parsed = organizationSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid organization data.", details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }
    const organization = await prisma.organization.update({
      where: { id: context.organizationId },
      data: { name: parsed.data.name },
      select: { id: true, name: true },
    });
    return NextResponse.json({ organization });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    return tenantErrorResponse(error);
  }
}
