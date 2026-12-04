/**
 * Parse user-entered euro amounts without relying on browser locale-specific
 * number input behavior. Accepts decimal comma or point and optional grouping.
 * Returns integer cents, or null for incomplete/invalid input.
 */
export function parseMoneyToCents(raw: string): number | null {
  let value = raw.trim().replace(/[€\s\u00a0]/g, "");
  if (!value) return null;

  const comma = value.lastIndexOf(",");
  const point = value.lastIndexOf(".");
  if (comma !== -1 && point !== -1) {
    const decimalSeparator = comma > point ? "," : ".";
    const groupingSeparator = decimalSeparator === "," ? /[.]/g : /[,]/g;
    value = value.replace(groupingSeparator, "");
    if (decimalSeparator === ",") value = value.replace(",", ".");
  } else if (comma !== -1) {
    value = value.replace(",", ".");
  }

  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1000000) return null;
  return Math.round((amount + Number.EPSILON) * 100);
}

export function formatCentsForInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
