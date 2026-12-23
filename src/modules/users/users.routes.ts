import { Router } from "express";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { adminSellersQuerySchema, adminUsersQuerySchema } from "./users.schema.js";
import {
  adminListSellers,
  adminListUsers,
  adminPromoteToSeller,
  adminSetUserBan,
} from "./users.service.js";

export const adminUsersRouter = Router();
adminUsersRouter.use(authenticate, requireRole("admin"));

adminUsersRouter.get("/", async (req, res) => {
  const { items, meta } = await adminListUsers(adminUsersQuerySchema.parse(req.query));
  ok(res, items, "Users", meta);
});

adminUsersRouter.patch("/:id/ban", async (req, res) => {
  ok(res, await adminSetUserBan(req.user!, req.params.id, true), "User banned");
});

adminUsersRouter.patch("/:id/unban", async (req, res) => {
  ok(res, await adminSetUserBan(req.user!, req.params.id, false), "User unbanned");
});

adminUsersRouter.patch("/:id/promote-seller", async (req, res) => {
  ok(res, await adminPromoteToSeller(req.user!, req.params.id), "User promoted to seller");
});

export const adminSellersRouter = Router();
adminSellersRouter.use(authenticate, requireRole("admin"));

adminSellersRouter.get("/", async (req, res) => {
  const { items, meta } = await adminListSellers(adminSellersQuerySchema.parse(req.query));
  ok(res, items, "Sellers", meta);
});
