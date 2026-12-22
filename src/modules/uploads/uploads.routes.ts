import express, { Router } from "express";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { AppError } from "../../middleware/error.js";
import { getImageHost } from "./image-host.js";
import { uploadImage, uploadSchema } from "./uploads.service.js";

export const uploadsRouter = Router();

// authenticate runs first so anonymous visitors never make the server read a large body.
// This router has its own JSON limit, so it must be mounted BEFORE the app-wide express.json().
uploadsRouter.post("/images", authenticate, express.json({ limit: "5mb" }), async (req, res) => {
  const input = uploadSchema.parse(req.body);

  const host = getImageHost();
  if (!host) throw new AppError(503, "Image uploads are not configured");

  const result = await uploadImage(host, input, req.user!.id);
  ok(res, result, "Image uploaded", undefined, 201);
});