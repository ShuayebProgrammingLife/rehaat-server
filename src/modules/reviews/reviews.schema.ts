import { z } from "zod";
import { paginationSchema } from "../../lib/pagination.js";

export const createReviewSchema = z.object({
  orderId: z.string().trim().min(1, "Order ID is required"),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(5, "Comment must be at least 5 characters").max(500),
});

export const reviewQuerySchema = paginationSchema;

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
