import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ACTIVE_ORGANIZATION_COOKIE } from "@/lib/tenancy/active-organization";

const schema = z.object({ organizationId: z.string().min(1).max(128) }).strict();

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return NextResponse.json({ error: "Se requiere autenticación." }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "El cuerpo JSON no es válido." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Organización no válida." }, { status: 400 });

  const membership = await prisma.membership.findUnique({
    where: { userId_organizationId: { userId: session.user.id, organizationId: parsed.data.organizationId } },
    select: { organizationId: true },
  });
  if (!membership) return NextResponse.json({ error: "No perteneces a esta organización." }, { status: 403 });

  const response = NextResponse.json({ success: true, organizationId: membership.organizationId });
  response.cookies.set(ACTIVE_ORGANIZATION_COOKIE, membership.organizationId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
