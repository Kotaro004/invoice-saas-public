// Pure helpers shared by server and client components. No server-only imports here.

export function formatMoney(cents: number, currency = "EUR"): string {
  try {
    return new Intl.NumberFormat("es-ES", { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

export function formatDocumentNumber(doc: { series: string; year: number; number: number | null }): string | null {
  return doc.number === null ? null : `${doc.series}-${doc.year}-${String(doc.number).padStart(4, "0")}`;
}

export const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Borrador",
  SENT: "Enviado",
  ACCEPTED: "Aceptado",
  REJECTED: "Rechazado",
  ISSUED: "Emitida",
  PAID: "Pagada",
  CANCELLED: "Anulada",
  OVERDUE: "Vencida",
};

export const TYPE_LABELS: Record<string, string> = {
  INVOICE: "Factura",
  QUOTE: "Presupuesto",
};

export function todayInputValue(offsetDays = 0): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}
