import { Router } from "express";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireApprovedSeller, requireRole } from "../../middleware/authorize.js";
import {
  getAdminStats,
  getPopularCategories,
  getSellerStats,
  getUserStats,
} from "./stats.service.js";

export const publicStatsRouter = Router();
publicStatsRouter.get("/popular-categories", async (_req, res) => {
  ok(res, await getPopularCategories(), "Popular categories");
});

export const userStatsRouter = Router();
userStatsRouter.use(authenticate);
userStatsRouter.get("/", async (req, res) => {
  ok(res, await getUserStats(req.user!.id), "User statistics");
});

export const sellerStatsRouter = Router();
sellerStatsRouter.use(authenticate, requireApprovedSeller);
sellerStatsRouter.get("/", async (req, res) => {
  ok(res, await getSellerStats(req.user!.id), "Seller statistics");
});

export const adminStatsRouter = Router();
adminStatsRouter.use(authenticate, requireRole("admin"));
adminStatsRouter.get("/", async (_req, res) => {
  ok(res, await getAdminStats(), "Admin statistics");
});
