import { Prisma } from "@prisma/client";

export const ROUNDING_MODE = Prisma.Decimal.ROUND_HALF_UP;

export function calculateLineAmounts(input: {
  quantity: string;
  unitPriceCents: number;
  taxPercentage: string;
}) {
  const quantity = new Prisma.Decimal(input.quantity);
  const subtotal = quantity.mul(input.unitPriceCents).toDecimalPlaces(0, ROUNDING_MODE);
  const tax = subtotal.mul(input.taxPercentage).div(100).toDecimalPlaces(0, ROUNDING_MODE);
  if (subtotal.gt(2147483647) || tax.gt(2147483647)) throw new RangeError("Line amount exceeds the supported integer-cent range.");
  const lineSubtotalCents = subtotal.toNumber();
  const taxAmountCents = tax.toNumber();
  return {
    lineSubtotalCents,
    taxAmountCents,
    lineTotalCents: lineSubtotalCents + taxAmountCents,
  };
}

export function calculateDocumentTotals(lines: Array<{ lineSubtotalCents: number; taxAmountCents: number; lineTotalCents: number; taxPercentage: string }>) {
  const byTaxRate = new Map<string, number>();
  for (const line of lines) {
    const rate = new Prisma.Decimal(line.taxPercentage).toString();
    byTaxRate.set(rate, (byTaxRate.get(rate) ?? 0) + line.taxAmountCents);
  }
  const subtotalCents = lines.reduce((sum, line) => sum + line.lineSubtotalCents, 0);
  const taxTotalCents = lines.reduce((sum, line) => sum + line.taxAmountCents, 0);
  const totalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  if ([subtotalCents, taxTotalCents, totalCents].some((value) => !Number.isSafeInteger(value) || value > 2147483647)) throw new RangeError("Document total exceeds the supported integer-cent range.");
  return {
    subtotalCents,
    taxTotalCents,
    totalCents,
    taxBreakdown: [...byTaxRate.entries()].map(([percentage, taxAmountCents]) => ({ percentage, taxAmountCents })),
  };
}
