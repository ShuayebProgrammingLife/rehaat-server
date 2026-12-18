import { Router } from "express";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { createCategorySchema, updateCategorySchema } from "./categories.schema.js";
import {
  createCategory,
  deleteCategory,
  getCategoryBySlug,
  listCategories,
  updateCategory,
} from "./categories.service.js";

export const publicCategoryRouter = Router();

publicCategoryRouter.get("/", async (_req, res) => {
  ok(res, await listCategories({ publicOnly: true }), "Categories");
});

publicCategoryRouter.get("/:slug", async (req, res) => {
  ok(res, await getCategoryBySlug(req.params.slug), "Category");
});

export const adminCategoryRouter = Router();
adminCategoryRouter.use(authenticate, requireRole("admin"));

adminCategoryRouter.get("/", async (_req, res) => {
  ok(res, await listCategories({ publicOnly: false }), "Categories");
});

adminCategoryRouter.post("/", async (req, res) => {
  const input = createCategorySchema.parse(req.body);
  ok(res, await createCategory(input), "Category created", undefined, 201);
});

adminCategoryRouter.patch("/:id", async (req, res) => {
  const input = updateCategorySchema.parse(req.body);
  ok(res, await updateCategory(req.params.id, input), "Category updated");
});

adminCategoryRouter.delete("/:id", async (req, res) => {
  await deleteCategory(req.params.id);
  ok(res, null, "Category deleted");
});