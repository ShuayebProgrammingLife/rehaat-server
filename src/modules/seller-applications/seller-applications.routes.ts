import { Router } from "express";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import {
  adminSellerApplicationQuerySchema,
  createSellerApplicationSchema,
  rejectSellerApplicationSchema,
} from "./seller-applications.schema.js";
import {
  adminGetSellerApplication,
  adminListSellerApplications,
  approveSellerApplication,
  createSellerApplication,
  getMyLatestApplication,
  rejectSellerApplication,
} from "./seller-applications.service.js";

// ----- User / pending seller: /api/v1/seller-applications -----
export const sellerApplicationRouter = Router();
sellerApplicationRouter.use(authenticate);

sellerApplicationRouter.post("/", async (req, res) => {
  const input = createSellerApplicationSchema.parse(req.body);
  ok(res, await createSellerApplication(req.user!, input), "Seller application submitted", undefined, 201);
});

sellerApplicationRouter.get("/me", async (req, res) => {
  ok(res, await getMyLatestApplication(req.user!), "Latest seller application");
});

// ----- Admin: /api/v1/admin/seller-applications -----
export const adminSellerApplicationRouter = Router();
adminSellerApplicationRouter.use(authenticate, requireRole("admin"));

adminSellerApplicationRouter.get("/", async (req, res) => {
  const query = adminSellerApplicationQuerySchema.parse(req.query);
  const { items, meta } = await adminListSellerApplications(query);
  ok(res, items, "Seller applications", meta);
});

adminSellerApplicationRouter.get("/:id", async (req, res) => {
  ok(res, await adminGetSellerApplication(req.params.id), "Seller application");
});

adminSellerApplicationRouter.patch("/:id/approve", async (req, res) => {
  ok(res, await approveSellerApplication(req.user!, req.params.id), "Seller application approved");
});

adminSellerApplicationRouter.patch("/:id/reject", async (req, res) => {
  const { reason } = rejectSellerApplicationSchema.parse(req.body);
  ok(res, await rejectSellerApplication(req.user!, req.params.id, reason), "Seller application rejected");
});
