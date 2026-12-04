import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { OrganizationRole } from "@prisma/client";

export type OrganizationContext = {
  userId: string;
  organizationId: string;
  role: OrganizationRole;
};

export class TenantAccessError extends Error {
  constructor(public readonly status: 400 | 401 | 403, message: string) {
    super(message);
    this.name = "TenantAccessError";
  }
}

export async function resolveOrganizationContext(
  userId: string,
  organizationId: string,
): Promise<OrganizationContext | null> {
  return prisma.membership.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    select: { userId: true, organizationId: true, role: true },
  });
}

export async function requireOrganizationContext(
  minimumRole: OrganizationRole = "MEMBER",
): Promise<OrganizationContext> {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) throw new TenantAccessError(401, "Se requiere autenticación.");

  const organizationId = requestHeaders.get("x-organization-id");
  if (!organizationId) {
    throw new TenantAccessError(400, "Falta el encabezado x-organization-id.");
  }

  const membership = await resolveOrganizationContext(session.user.id, organizationId);
  if (!membership) {
    throw new TenantAccessError(403, "No perteneces a esta organización.");
  }
  if (minimumRole === "ADMIN" && membership.role !== "ADMIN") {
    throw new TenantAccessError(403, "Se requiere el rol de administrador.");
  }
  return membership;
}
