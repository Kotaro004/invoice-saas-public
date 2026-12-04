import { Resend } from "resend";
import { prisma } from "@/lib/prisma";
import { generateDocumentPdf, readDocumentPdf } from "@/lib/billing/document-pdf-service";

const resend = new Resend(process.env.RESEND_API_KEY);

export async function sendDocumentEmail(emailLogId: string) {
  if (process.env.DEMO_MODE === "true") throw new Error("DOCUMENT_EMAIL_DELIVERY_DISABLED_IN_DEMO");
  const log = await prisma.emailLog.findUnique({ where: { id: emailLogId } });
  if (!log) throw new Error("EMAIL_LOG_NOT_FOUND");
  if (log.status === "SENT") return { skipped: true };

  const document = await prisma.document.findFirst({
    where: { id: log.documentId, organizationId: log.organizationId },
    include: { lines: { orderBy: { position: "asc" } } },
  });
  if (!document) throw new Error("DOCUMENT_NOT_FOUND");
  if (!document.number || !document.issuedAt || !["SENT", "ISSUED", "PAID"].includes(document.status)) {
    throw new Error("DOCUMENT_NOT_ISSUED");
  }
  if (!document.customerEmailSnapshot || document.customerEmailSnapshot !== log.recipient) {
    throw new Error("RECIPIENT_SNAPSHOT_MISMATCH");
  }

  if (!document.pdfStorageKey) await generateDocumentPdf(log.organizationId, document.id);
  const pdf = await readDocumentPdf(log.organizationId, document.id);
  if (!pdf) throw new Error("PDF_NOT_FOUND");

  await prisma.emailLog.update({
    where: { id: emailLogId },
    data: { status: "QUEUED", error: null },
  });

  const subject = document.type === "INVOICE" ? "Tu factura" : "Tu presupuesto";
  const documentNumber = document.series + "-" + document.year + "-" + String(document.number).padStart(4, "0");
  const result = await resend.emails.send({
    from: process.env.EMAIL_FROM ?? "Invoice SaaS <no-reply@example.com>",
    to: log.recipient,
    subject,
    text: "Adjuntamos el documento " + documentNumber + " en PDF. Este documento contiene datos de demostración.",
    attachments: [{ filename: documentNumber + ".pdf", content: pdf.toString("base64") }],
  }, { idempotencyKey: "invoice-saas-email-" + emailLogId });

  if (result.error) throw new Error(result.error.message || "RESEND_SEND_FAILED");
  await prisma.emailLog.update({
    where: { id: emailLogId },
    data: { status: "SENT", resendId: result.data?.id ?? null, sentAt: new Date(), error: null },
  });
  return { sent: true, resendId: result.data?.id ?? null };
}
