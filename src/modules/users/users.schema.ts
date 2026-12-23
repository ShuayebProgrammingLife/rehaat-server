import { z } from "zod";
import { paginationSchema } from "../../lib/pagination.js";
import { APPLICATION_STATUSES } from "../../types/models.js";

export const adminUsersQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  role: z.enum(["admin", "user", "seller"]).optional(),
});

export const adminSellersQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
});

export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminSellersQuery = z.infer<typeof adminSellersQuerySchema>;
