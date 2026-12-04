import { z } from "zod";

export const productSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional(),
  unitPriceCents: z.number().int().min(0).max(100000000),
  taxRateId: z.string().cuid().optional().nullable(),
  isActive: z.boolean().optional(),
}).strict();

export const taxRateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  percentage: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).refine((v) => Number(v) >= 0 && Number(v) <= 100),
  isActive: z.boolean().optional(),
}).strict();

export const documentSchema = z.object({
  type: z.enum(["QUOTE", "INVOICE"]),
  customerId: z.string().cuid(),
  issueDate: z.string().datetime({ offset: true }),
  dueDate: z.string().datetime({ offset: true }).optional().nullable(),
  currency: z.string().regex(/^[A-Za-z]{3}$/).transform((value) => value.toUpperCase()).default("EUR"),
  notes: z.string().max(5000).optional().nullable(),
  lines: z.array(z.object({
    description: z.string().trim().min(1).max(500),
    quantity: z.string().regex(/^\d{1,9}(\.\d{1,3})?$/).refine((v) => Number(v) > 0),
    unitPriceCents: z.number().int().min(0).max(100000000),
    taxPercentage: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).refine((v) => Number(v) >= 0 && Number(v) <= 100),
  }).strict()).min(1).max(200),
}).strict();

export const documentUpdateSchema = documentSchema.omit({ type: true }).partial().strict();
