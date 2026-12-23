import { z } from "zod";
import { paginationSchema } from "../../lib/pagination.js";
import { ORDER_STATUSES } from "../../types/models.js";

export const shippingAddressSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(80),
  phone: z.string().trim().min(6, "Phone number is required").max(25),
  address: z.string().trim().min(5, "Shipping address is required").max(200),
  city: z.string().trim().min(2, "City is required").max(60),
  notes: z.string().trim().max(300).optional(),
});

export const createOrderSchema = z.object({
  listingId: z.string().trim().min(1, "Listing ID is required"),
  shippingAddress: shippingAddressSchema,
});

export const orderListQuerySchema = paginationSchema.extend({
  status: z.enum(ORDER_STATUSES).optional(),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;
