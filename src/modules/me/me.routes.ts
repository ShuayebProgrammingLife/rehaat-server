import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";

export const meRouter = Router();

meRouter.get("/", authenticate, (req, res) => {
  res.json({ success: true, message: "Authenticated", data: req.user });
});