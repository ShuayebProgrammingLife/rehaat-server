import { Router } from "express";
import { z } from "zod";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireApprovedSeller, requireRole } from "../../middleware/authorize.js";
import {
  adminListQuerySchema,
  createListingSchema,
  featureListingSchema,
  publicListQuerySchema,
  rejectListingSchema,
  sellerListQuerySchema,
  updateListingSchema,
} from "./listings.schema.js";
import {
  adminListListings,
  adminRemoveListing,
  approveListing,
  createListing,
  deleteMyListing,
  getMyListing,
  getPublicListing,
  listFeaturedListings,
  listMyListings,
  listPublicListings,
  rejectListing,
  setListingFeatured,
  updateMyListing,
  getListingFilters,
} from "./listings.service.js";

// ----- Public: /api/v1/listings -----
export const publicListingRouter = Router();

publicListingRouter.get("/", async (req, res) => {
  const { items, meta } = await listPublicListings(publicListQuerySchema.parse(req.query));
  ok(res, items, "Listings", meta);
});

publicListingRouter.get("/featured", async (req, res) => {
  const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(24).default(8) }).parse(req.query);
  ok(res, await listFeaturedListings(limit), "Featured listings");
});

publicListingRouter.get("/filters", async (_req, res) => {
  ok(res, await getListingFilters(), "Listing filters");
});

publicListingRouter.get("/:id", async (req, res) => {
  ok(res, await getPublicListing(req.params.id), "Listing");
});

// ----- Seller: /api/v1/seller/listings (approved sellers only) -----
export const sellerListingRouter = Router();
sellerListingRouter.use(authenticate, requireApprovedSeller);

sellerListingRouter.post("/", async (req, res) => {
  const input = createListingSchema.parse(req.body);
  ok(res, await createListing(req.user!, input), "Listing submitted for review", undefined, 201);
});

sellerListingRouter.get("/", async (req, res) => {
  const { items, meta } = await listMyListings(req.user!, sellerListQuerySchema.parse(req.query));
  ok(res, items, "Your listings", meta);
});

sellerListingRouter.get("/:id", async (req, res) => {
  ok(res, await getMyListing(req.user!, req.params.id), "Listing");
});

sellerListingRouter.patch("/:id", async (req, res) => {
  const input = updateListingSchema.parse(req.body);
  ok(res, await updateMyListing(req.user!, req.params.id, input), "Listing updated and sent for review");
});

sellerListingRouter.delete("/:id", async (req, res) => {
  await deleteMyListing(req.user!, req.params.id);
  ok(res, null, "Listing deleted");
});

// ----- Admin: /api/v1/admin/listings -----
export const adminListingRouter = Router();
adminListingRouter.use(authenticate, requireRole("admin"));

adminListingRouter.get("/", async (req, res) => {
  const { items, meta } = await adminListListings(adminListQuerySchema.parse(req.query));
  ok(res, items, "Listings", meta);
});

adminListingRouter.patch("/:id/approve", async (req, res) => {
  ok(res, await approveListing(req.params.id), "Listing approved");
});

adminListingRouter.patch("/:id/reject", async (req, res) => {
  const { reason } = rejectListingSchema.parse(req.body);
  ok(res, await rejectListing(req.params.id, reason), "Listing rejected");
});

adminListingRouter.patch("/:id/feature", async (req, res) => {
  const { isFeatured } = featureListingSchema.parse(req.body);
  ok(res, await setListingFeatured(req.params.id, isFeatured), "Listing updated");
});

adminListingRouter.delete("/:id", async (req, res) => {
  await adminRemoveListing(req.params.id);
  ok(res, null, "Listing removed");
});