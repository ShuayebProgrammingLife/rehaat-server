import { z } from "zod";
import { paginationSchema } from "../../lib/pagination.js";
import { CONDITIONS, LISTING_STATUSES } from "../../types/models.js";

const shape = {
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(20).max(2000),
  price: z.number().int().positive().max(100_000_000),
  categoryId: z.string().min(1),
  condition: z.enum(CONDITIONS),
  location: z.string().trim().min(2).max(80),
  images: z
    .array(z.string().url().refine((u) => u.startsWith("https://"), "Images must use https"))
    .min(1)
    .max(6),
};

export const createListingSchema = z.object(shape);

export const updateListingSchema = z
  .object(shape)
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field to update");

export const rejectListingSchema = z.object({ reason: z.string().trim().min(3).max(300) });
export const featureListingSchema = z.object({ isFeatured: z.boolean() });

export const SORTS = ["newest", "oldest", "price_asc", "price_desc", "popular"] as const;

const csv = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined));

export const publicListQuerySchema = paginationSchema
  .extend({
    q: z.string().trim().max(100).optional(),
    category: csv,
    condition: csv.refine(
      (list) => !list || list.every((c) => (CONDITIONS as readonly string[]).includes(c)),
      "Invalid condition",
    ),
    location: z.string().trim().max(80).optional(),
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    sort: z.enum(SORTS).default("newest"),
  })
  .refine(
    (v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice,
    { message: "minPrice cannot be greater than maxPrice", path: ["minPrice"] },
  );

export const sellerListQuerySchema = paginationSchema.extend({
  status: z.enum(LISTING_STATUSES).optional(),
});

export const adminListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(LISTING_STATUSES).optional(),
  featured: z.enum(["true", "false"]).optional(),
  sort: z.enum(SORTS).default("newest"),
});

export type CreateListingInput = z.infer<typeof createListingSchema>;
export type UpdateListingInput = z.infer<typeof updateListingSchema>;
export type PublicListQuery = z.infer<typeof publicListQuerySchema>;
export type SellerListQuery = z.infer<typeof sellerListQuerySchema>;
export type AdminListQuery = z.infer<typeof adminListQuerySchema>;