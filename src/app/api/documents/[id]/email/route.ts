import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOrganizationContext } from "@/lib/tenancy/organization-context";
import { tenantErrorResponse } from "@/lib/tenancy/tenant-response";
import { enqueueDocumentEmail } from "@/lib/email/queue";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Ctx) {
  try {
    const organization = await requireOrganizationContext();
    const { id } = await context.params;
    const document = await prisma.document.findFirst({ where: { id, organizationId: organization.organizationId }, select: { id: true } });
    if (!document) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    const emails = await prisma.emailLog.findMany({ where: { documentId: id, organizationId: organization.organizationId }, orderBy: { createdAt: "desc" }, select: { id: true, recipient: true, status: true, error: true, queuedAt: true, sentAt: true } });
    return NextResponse.json({ emails });
  } catch (error) { return tenantErrorResponse(error); }
}

export async function POST(_request: Request, context: Ctx) {
  try {
    const organization = await requireOrganizationContext();
    const { id } = await context.params;
    const document = await prisma.document.findFirst({
      where: { id, organizationId: organization.organizationId },
      select: { id: true, type: true, status: true, number: true, issuedAt: true, customerEmailSnapshot: true },
    });
    if (!document) return NextResponse.json({ error: "Document not found." }, { status: 404 });
    if (!document.number || !document.issuedAt || !["SENT", "ISSUED", "PAID"].includes(document.status)) {
      return NextResponse.json({ error: "Only issued documents can be emailed." }, { status: 409 });
    }
    if (!document.customerEmailSnapshot) {
      return NextResponse.json({ error: "The document has no customer email address." }, { status: 400 });
    }

    const alreadyQueued = await prisma.emailLog.findFirst({
      where: {
        documentId: document.id,
        organizationId: organization.organizationId,
        status: "QUEUED",
        queuedAt: { gte: new Date(Date.now() - 5 * 60_000) },
      },
      select: { id: true },
    });
    if (alreadyQueued) {
      return NextResponse.json({ error: "An email for this document is already being sent." }, { status: 409 });
    }

    const log = await prisma.emailLog.create({
      data: {
        organizationId: organization.organizationId,
        documentId: document.id,
        recipient: document.customerEmailSnapshot,
      },
    });
    try {
      await enqueueDocumentEmail(log.id);
    } catch (error) {
      await prisma.emailLog.update({
        where: { id: log.id },
        data: { status: "FAILED", error: error instanceof Error ? error.message.slice(0, 2000) : "QUEUE_ERROR" },
      });
      throw error;
    }
    return NextResponse.json({ email: { id: log.id, status: log.status, recipient: log.recipient } }, { status: 202 });
  } catch (error) {
    return tenantErrorResponse(error);
  }
}
