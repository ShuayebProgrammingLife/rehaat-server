import type { Document } from "mongodb";
import { categoriesCol, listingsCol } from "../../lib/collections.js";
import { toObjectId } from "../../lib/object-id.js";
import { slugify } from "../../lib/text.js";
import { AppError } from "../../middleware/error.js";
import type { CategoryDoc } from "../../types/models.js";
import type { CreateCategoryInput, UpdateCategoryInput } from "./categories.schema.js";

export async function listCategories(options: { publicOnly: boolean }) {
  // Public pages count only live listings; the admin sees every listing attached to the category.
  const countMatch: Document = options.publicOnly
    ? { status: "approved", isDeleted: false }
    : {};

  const pipeline: Document[] = [
    ...(options.publicOnly ? [{ $match: { isActive: true } }] : []),
    {
      $lookup: {
        from: "listings",
        let: { cid: "$_id" },
        pipeline: [
          { $match: { $expr: { $eq: ["$categoryId", "$$cid"] }, ...countMatch } },
          { $count: "n" },
        ],
        as: "counts",
      },
    },
    { $addFields: { listingCount: { $ifNull: [{ $first: "$counts.n" }, 0] } } },
    { $project: { counts: 0 } },
    { $sort: { name: 1 } },
  ];

  const col = await categoriesCol();
  return col.aggregate(pipeline).toArray();
}

export async function getCategoryBySlug(slug: string) {
  const col = await categoriesCol();
  const category = await col.findOne({ slug, isActive: true });
  if (!category) throw new AppError(404, "Category not found");
  return category;
}

export async function createCategory(input: CreateCategoryInput) {
  const col = await categoriesCol();
  const now = new Date();
  const doc = { ...input, slug: slugify(input.name), createdAt: now, updatedAt: now };
  const { insertedId } = await col.insertOne(doc as CategoryDoc);
  return { ...doc, _id: insertedId };
}

export async function updateCategory(id: string, input: UpdateCategoryInput) {
  const col = await categoriesCol();
  const set: Partial<CategoryDoc> = { ...input, updatedAt: new Date() };
  if (input.name) set.slug = slugify(input.name);

  const updated = await col.findOneAndUpdate(
    { _id: toObjectId(id, "category id") },
    { $set: set },
    { returnDocument: "after" },
  );
  if (!updated) throw new AppError(404, "Category not found");
  return updated;
}

export async function deleteCategory(id: string) {
  const _id = toObjectId(id, "category id");
  const attached = await (await listingsCol()).countDocuments({ categoryId: _id });
  if (attached > 0) {
    throw new AppError(409, `Cannot delete: ${attached} listing(s) use this category. Deactivate it instead.`);
  }
  const { deletedCount } = await (await categoriesCol()).deleteOne({ _id });
  if (!deletedCount) throw new AppError(404, "Category not found");
}