import { z } from "zod";
export const customerSchema = z.object({ name: z.string().trim().min(1).max(120), email: z.string().trim().email().max(254).optional().or(z.literal("")) }).strict();