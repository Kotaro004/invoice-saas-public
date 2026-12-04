import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createMembershipWithinTransaction } from "@/lib/billing/plan-service";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";

const addSchema = z.object({ email: z.string().trim().email().max(254) }).strict();

export async function GET() {
  try {
    const context = await requireOrganizationContext("ADMIN");
    const [members, subscription] = await Promise.all([
      prisma.membership.findMany({
        where: { organizationId: context.organizationId },
        orderBy: [{ role: "asc" }, { createdAt: "asc" }],
        select: { userId: true, role: true, createdAt: true, user: { select: { name: true, email: true } } },
      }),
      prisma.subscription.findUnique({ where: { organizationId: context.organizationId }, select: { stripeStatus: true, stripePriceId: true, currentPeriodEnd: true, cancelAtPeriodEnd: true } }),
    ]);
    const { getEffectivePlan, PLAN_LIMITS } = await import("@/lib/billing/plan-service");
    const plan = getEffectivePlan(subscription);
    return NextResponse.json({ members, plan, memberLimit: PLAN_LIMITS[plan].members });
  } catch (error) { return tenantErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const context = await requireOrganizationContext("ADMIN");
    const parsed = addSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Correo electrónico no válido." }, { status: 400 });
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() }, select: { id: true } });
    if (!user) return NextResponse.json({ error: "No existe una cuenta registrada con ese correo." }, { status: 404 });
    try {
      await prisma.$transaction(async tx => createMembershipWithinTransaction(tx, {
        organizationId: context.organizationId, userId: user.id, role: "MEMBER",
      }));
    } catch (error) {
      if (error instanceof Error && error.message === "MEMBER_LIMIT_REACHED") return NextResponse.json({ error: "Has alcanzado el límite de miembros de tu plan." }, { status: 409 });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return NextResponse.json({ error: "Esta persona ya pertenece a la organización." }, { status: 409 });
      throw error;
    }
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "El cuerpo JSON no es válido." }, { status: 400 });
    return tenantErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const context = await requireOrganizationContext("ADMIN");
    const body = await request.json() as unknown;
    const parsed = z.object({ userId: z.string().min(1), role: z.enum(["ADMIN", "MEMBER"]) }).strict().safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Datos de miembro no válidos." }, { status: 400 });
    const updated = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${context.organizationId} FOR UPDATE`;
      const target = await tx.membership.findUnique({ where: { userId_organizationId: { userId: parsed.data.userId, organizationId: context.organizationId } } });
      if (!target) return "NOT_FOUND" as const;
      if (target.role === "ADMIN" && parsed.data.role === "MEMBER") {
        const admins = await tx.membership.count({ where: { organizationId: context.organizationId, role: "ADMIN" } });
        if (admins <= 1) return "LAST_ADMIN" as const;
      }
      return tx.membership.update({
        where: { userId_organizationId: { userId: parsed.data.userId, organizationId: context.organizationId } },
        data: { role: parsed.data.role },
        select: { userId: true, role: true },
      });
    });
    if (updated === "NOT_FOUND") return NextResponse.json({ error: "Miembro no encontrado." }, { status: 404 });
    if (updated === "LAST_ADMIN") return NextResponse.json({ error: "La organización debe conservar al menos un administrador." }, { status: 409 });
    return NextResponse.json({ member: updated });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "El cuerpo JSON no es válido." }, { status: 400 });
    return tenantErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const context = await requireOrganizationContext("ADMIN");
    const userId = new URL(request.url).searchParams.get("userId");
    if (!userId) return NextResponse.json({ error: "Falta el identificador del miembro." }, { status: 400 });
    const result = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${context.organizationId} FOR UPDATE`;
      const target = await tx.membership.findUnique({ where: { userId_organizationId: { userId, organizationId: context.organizationId } } });
      if (!target) return "NOT_FOUND" as const;
      if (target.role === "ADMIN") {
        const admins = await tx.membership.count({ where: { organizationId: context.organizationId, role: "ADMIN" } });
        if (admins <= 1) return "LAST_ADMIN" as const;
      }
      await tx.membership.delete({ where: { userId_organizationId: { userId, organizationId: context.organizationId } } });
      return "DELETED" as const;
    });
    if (result === "NOT_FOUND") return NextResponse.json({ error: "Miembro no encontrado." }, { status: 404 });
    if (result === "LAST_ADMIN") return NextResponse.json({ error: "No puedes eliminar al último administrador." }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch (error) { return tenantErrorResponse(error); }
}
