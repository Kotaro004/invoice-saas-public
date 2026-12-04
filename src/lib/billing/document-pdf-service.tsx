import * as React from "react";
import { Document as PdfDocument, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { createPdfStorage } from "@/lib/billing/pdf-storage";

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 9, color: "#172033", fontFamily: "Helvetica" },
  header: { flexDirection: "row", justifyContent: "space-between", marginBottom: 28 },
  title: { fontSize: 22, fontWeight: 700, marginBottom: 5 },
  muted: { color: "#64748b", fontSize: 8 },
  section: { marginBottom: 18 },
  sectionTitle: { fontSize: 10, fontWeight: 700, marginBottom: 6 },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: 5 },
  tableHeader: { flexDirection: "row", backgroundColor: "#eef2f7", padding: 7, fontWeight: 700 },
  tableRow: { flexDirection: "row", padding: 7, borderBottomWidth: 1, borderBottomColor: "#e2e8f0" },
  description: { flex: 4 },
  quantity: { flex: 1, textAlign: "right" },
  amount: { flex: 1.5, textAlign: "right" },
  totals: { width: 210, alignSelf: "flex-end", marginTop: 12 },
  total: { fontSize: 12, fontWeight: 700, marginTop: 7 },
  demo: { color: "#b91c1c", fontSize: 10, fontWeight: 700, marginBottom: 12, textTransform: "uppercase" },
  footer: { position: "absolute", bottom: 28, left: 40, right: 40, color: "#64748b", fontSize: 7, textAlign: "center" },
});

function money(cents: number, currency: string) {
  return new Intl.NumberFormat("es-ES", { style: "currency", currency }).format(cents / 100);
}

function date(value: Date) {
  return new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeZone: "UTC" }).format(value);
}

function PdfTemplate({ document }: { document: NonNullable<Awaited<ReturnType<typeof loadDocument>>> }) {
  const number = `${document.series}-${document.year}-${String(document.number).padStart(4, "0")}`;
  const title = document.type === "INVOICE" ? "Factura" : "Presupuesto";
  return (
    <PdfDocument>
      <Page size="A4" style={styles.page}>
        <Text style={styles.demo}>Documento de demostración</Text>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.muted}>{number}</Text>
            <Text style={styles.muted}>Fecha: {date(document.issueDate)}</Text>
            {document.dueDate ? <Text style={styles.muted}>Vencimiento: {date(document.dueDate)}</Text> : null}
          </View>
          <View>
            <Text style={styles.sectionTitle}>{document.issuerNameSnapshot}</Text>
            <Text>NIF: B-12345678</Text>
            <Text>C/ Ejemplo 123, 08000 Barcelona, España</Text>
            <Text style={styles.muted}>Datos fiscales ficticios</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Cliente</Text>
          <Text>{document.customerNameSnapshot}</Text>
          {document.customerEmailSnapshot ? <Text>{document.customerEmailSnapshot}</Text> : null}
          <Text>NIF: 12345678Z · Dirección de demostración</Text>
          <Text style={styles.muted}>Datos fiscales ficticios</Text>
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.description}>Descripción</Text>
          <Text style={styles.quantity}>Cantidad</Text>
          <Text style={styles.amount}>Precio</Text>
          <Text style={styles.amount}>IVA</Text>
          <Text style={styles.amount}>Total</Text>
        </View>
        {document.lines.map((line) => (
          <View style={styles.tableRow} key={line.id}>
            <Text style={styles.description}>{line.description}</Text>
            <Text style={styles.quantity}>{line.quantity.toString()}</Text>
            <Text style={styles.amount}>{money(line.unitPriceCents, document.currency)}</Text>
            <Text style={styles.amount}>{line.taxPercentage.toString()}%</Text>
            <Text style={styles.amount}>{money(line.lineTotalCents, document.currency)}</Text>
          </View>
        ))}

        <View style={styles.totals}>
          <View style={styles.row}><Text>Base imponible</Text><Text>{money(document.subtotalCents, document.currency)}</Text></View>
          <View style={styles.row}><Text>IVA</Text><Text>{money(document.taxTotalCents, document.currency)}</Text></View>
          <View style={styles.row}><Text style={styles.total}>Total</Text><Text style={styles.total}>{money(document.totalCents, document.currency)}</Text></View>
        </View>

        {document.notes ? <View style={styles.section}><Text style={styles.sectionTitle}>Notas</Text><Text>{document.notes}</Text></View> : null}
        <Text style={styles.footer}>Documento generado para demostración. Los datos fiscales mostrados son ficticios.</Text>
      </Page>
    </PdfDocument>
  );
}

async function loadDocument(organizationId: string, documentId: string) {
  return prisma.document.findFirst({
    where: { id: documentId, organizationId },
    include: { lines: { orderBy: { position: "asc" } } },
  });
}

export async function generateDocumentPdf(organizationId: string, documentId: string) {
  const document = await loadDocument(organizationId, documentId);
  if (!document) throw new Error("DOCUMENT_NOT_FOUND");
  if (!document.number || !document.issuedAt) throw new Error("DOCUMENT_NOT_ISSUED");

  const storage = createPdfStorage();
  const storageKey = document.pdfStorageKey ?? `${organizationId}/${documentId}.pdf`;
  const existing = await storage.read(storageKey);
  if (existing) {
    if (!document.pdfStorageKey || !document.pdfGeneratedAt) {
      const generatedAt = document.pdfGeneratedAt ?? new Date();
      await prisma.document.updateMany({
        where: { id: documentId, organizationId, pdfStorageKey: null },
        data: { pdfStorageKey: storageKey, pdfGeneratedAt: generatedAt },
      });
      return { storageKey, generatedAt, reused: true };
    }
    return { storageKey, generatedAt: document.pdfGeneratedAt, reused: true };
  }

  const contents = await renderToBuffer(<PdfTemplate document={document} />);
  await storage.writeIfAbsent(storageKey, Buffer.from(contents));
  const generatedAt = document.pdfGeneratedAt ?? new Date();
  await prisma.document.updateMany({
    where: { id: documentId, organizationId, pdfStorageKey: null },
    data: { pdfStorageKey: storageKey, pdfGeneratedAt: generatedAt },
  });
  const saved = await prisma.document.findFirst({
    where: { id: documentId, organizationId },
    select: { pdfStorageKey: true, pdfGeneratedAt: true },
  });
  return {
    storageKey: saved?.pdfStorageKey ?? storageKey,
    generatedAt: saved?.pdfGeneratedAt ?? generatedAt,
    reused: false,
  };
}

export async function readDocumentPdf(organizationId: string, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, organizationId },
    select: { pdfStorageKey: true },
  });
  if (!document?.pdfStorageKey) return null;
  return createPdfStorage().read(document.pdfStorageKey);
}
