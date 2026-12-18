import { z } from "zod";

const shape = {
  name: z.string().trim().min(2).max(50),
  description: z.string().trim().max(300),
  image: z.union([z.literal(""), z.string().url()]),
  isActive: z.boolean(),
};

export const createCategorySchema = z.object({
  name: shape.name,
  description: shape.description.default(""),
  image: shape.image.default(""),
  isActive: shape.isActive.default(true),
});

export const updateCategorySchema = z
  .object(shape)
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one field to update");

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;