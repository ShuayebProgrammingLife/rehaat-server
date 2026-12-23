import { Router } from "express";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { createReviewSchema, reviewQuerySchema } from "./reviews.schema.js";
import {
  adminDeleteReview,
  adminListReviews,
  createReview,
  listListingReviews,
  listMyReviews,
  listSellerReviews,
} from "./reviews.service.js";

export const reviewsRouter = Router();
reviewsRouter.use(authenticate);

reviewsRouter.post("/", async (req, res) => {
  const input = createReviewSchema.parse(req.body);
  ok(res, await createReview(req.user!, input), "Review submitted", undefined, 201);
});

reviewsRouter.get("/me", async (req, res) => {
  const { page, limit } = reviewQuerySchema.parse(req.query);
  const { items, meta } = await listMyReviews(req.user!, page, limit);
  ok(res, items, "Your reviews", meta);
});

export const publicListingReviewsRouter = Router({ mergeParams: true });
publicListingReviewsRouter.get("/:id/reviews", async (req, res) => {
  const { page, limit } = reviewQuerySchema.parse(req.query);
  const { items, meta } = await listListingReviews(req.params.id, page, limit);
  ok(res, items, "Listing reviews", meta);
});

export const publicSellerReviewsRouter = Router({ mergeParams: true });
publicSellerReviewsRouter.get("/:id/reviews", async (req, res) => {
  const { page, limit } = reviewQuerySchema.parse(req.query);
  const { items, meta } = await listSellerReviews(req.params.id, page, limit);
  ok(res, items, "Seller reviews", meta);
});

export const adminReviewsRouter = Router();
adminReviewsRouter.use(authenticate, requireRole("admin"));

adminReviewsRouter.get("/", async (req, res) => {
  const { page, limit } = reviewQuerySchema.parse(req.query);
  const { items, meta } = await adminListReviews(page, limit);
  ok(res, items, "Reviews", meta);
});

adminReviewsRouter.delete("/:id", async (req, res) => {
  await adminDeleteReview(req.params.id);
  ok(res, null, "Review deleted");
});
