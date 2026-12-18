import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireApprovedSeller, requireRole } from "../../middleware/authorize.js";

export const devRbacRouter = Router();

const ok = (area: string) => (req: import("express").Request, res: import("express").Response) =>
  res.json({ success: true, message: `Access granted to ${area}`, data: req.user });

devRbacRouter.get("/buyer", authenticate, requireRole("user", "seller"), ok("buyer area"));
devRbacRouter.get("/seller", authenticate, requireApprovedSeller, ok("seller area"));
devRbacRouter.get("/admin", authenticate, requireRole("admin"), ok("admin area"));