import { z } from "zod";
import { paginationSchema } from "../../lib/pagination.js";
import { APPLICATION_STATUSES } from "../../types/models.js";

export const createSellerApplicationSchema = z.object({
  businessName: z.string().trim().min(3, "Business name must be at least 3 characters").max(80),
  businessDescription: z
    .string()
    .trim()
    .min(20, "Description must be at least 20 characters")
    .max(500),
  nidOrDocument: z
    .string()
    .trim()
    .url("Upload a valid document URL")
    .refine((u) => u.startsWith("https://"), "Document URL must use https"),
});

export const adminSellerApplicationQuerySchema = paginationSchema.extend({
  status: z.enum(APPLICATION_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
});

export const rejectSellerApplicationSchema = z.object({
  reason: z.string().trim().min(3, "Please provide a rejection reason").max(300),
});

export type CreateSellerApplicationInput = z.infer<typeof createSellerApplicationSchema>;
export type AdminSellerApplicationQuery = z.infer<typeof adminSellerApplicationQuerySchema>;
