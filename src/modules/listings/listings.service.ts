import { ObjectId, type Document, type Filter } from "mongodb";
import { categoriesCol, listingsCol, ordersCol, usersCol } from "../../lib/collections.js";
import { toObjectId } from "../../lib/object-id.js";
import { pageMeta } from "../../lib/pagination.js";
import { escapeRegex } from "../../lib/text.js";
import type { AuthUser } from "../../middleware/authenticate.js";
import { AppError } from "../../middleware/error.js";
import { notify } from "../notifications/notifications.service.js";
import { getSellerRatingSummary } from "../reviews/reviews.service.js";
import type { ListingDoc } from "../../types/models.js";

import { CONDITIONS } from "../../types/models.js";

import type {
  AdminListQuery,
  CreateListingInput,
  PublicListQuery,
  SellerListQuery,
  UpdateListingInput,
} from "./listings.schema.js";

const SORT_STAGES: Record<PublicListQuery["sort"], Record<string, 1 | -1>> = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: -1 },
  popular: { views: -1, _id: -1 },
};

// Compact shape used by listing cards (home, browse, category pages).
const CARD_STAGES: Document[] = [
  { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
  { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
  {
    $project: {
      title: 1,
      price: 1,
      condition: 1,
      location: 1,
      images: 1,
      views: 1,
      isFeatured: 1,
      createdAt: 1,
      shortDescription: { $substrCP: ["$description", 0, 120] },
      category: { _id: "$category._id", name: "$category.name", slug: "$category.slug" },
    },
  },
];

async function assertActiveCategory(categoryId: string) {
  const _id = toObjectId(categoryId, "category id");
  const category = await (await categoriesCol()).findOne({ _id, isActive: true });
  if (!category) throw new AppError(400, "Selected category does not exist or is inactive");
  return _id;
}

// ---------- Public ----------

// Builds the MongoDB filter for the public browse page. Returns null when the
// requested category does not exist, because nothing can match then.
async function buildPublicFilter(query: PublicListQuery): Promise<Filter<ListingDoc> | null> {
  const filter: Filter<ListingDoc> = { status: "approved", isDeleted: false };

  // Search: every word must appear in the title or the description.
  if (query.q) {
    const words = query.q.split(/\s+/).filter(Boolean).slice(0, 5);
    filter.$and = words.map((word) => {
      const rx = { $regex: escapeRegex(word), $options: "i" };
      return { $or: [{ title: rx }, { description: rx }] };
    });
  }

  if (query.category) {
    const categories = await (await categoriesCol())
      .find({ slug: { $in: query.category }, isActive: true }, { projection: { _id: 1 } })
      .toArray();
    if (categories.length === 0) return null;
    filter.categoryId = { $in: categories.map((c) => c._id) };
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    const price: { $gte?: number; $lte?: number } = {};
    if (query.minPrice !== undefined) price.$gte = query.minPrice;
    if (query.maxPrice !== undefined) price.$lte = query.maxPrice;
    filter.price = price;
  }

  if (query.condition) filter.condition = { $in: query.condition as ListingDoc["condition"][] };
  if (query.location) filter.location = { $regex: escapeRegex(query.location), $options: "i" };

  return filter;
}

export async function listPublicListings(query: PublicListQuery) {
  const { page, limit, sort } = query;
  const filter = await buildPublicFilter(query);
  if (!filter) return { items: [], meta: pageMeta(0, page, limit) };

  const col = await listingsCol();
  const [items, total] = await Promise.all([
    col
      .aggregate([
        { $match: filter },
        { $sort: SORT_STAGES[sort] },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        ...CARD_STAGES,
      ])
      .toArray(),
    col.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(total, page, limit) };
}

// Values for the filter sidebar: price range, cities that have listings, conditions.
export async function getListingFilters() {
  const col = await listingsCol();
  const [row] = await col
    .aggregate([
      { $match: { status: "approved", isDeleted: false } },
      {
        $group: {
          _id: null,
          minPrice: { $min: "$price" },
          maxPrice: { $max: "$price" },
          locations: { $addToSet: "$location" },
        },
      },
    ])
    .toArray();

  const locations = ((row?.locations ?? []) as string[]).sort((a, b) => a.localeCompare(b));
  return { minPrice: row?.minPrice ?? 0, maxPrice: row?.maxPrice ?? 0, locations, conditions: [...CONDITIONS] };
}

// Featured listings first, then the newest approved ones, so the home page is never empty.
export async function listFeaturedListings(limit: number) {
  const col = await listingsCol();
  return col
    .aggregate([
      { $match: { status: "approved", isDeleted: false } },
      { $sort: { isFeatured: -1, createdAt: -1, _id: -1 } },
      { $limit: limit },
      ...CARD_STAGES,
    ])
    .toArray();
}

export async function getPublicListing(id: string) {
  const _id = toObjectId(id, "listing id");
  const col = await listingsCol();
  const listing = await col.findOneAndUpdate(
    { _id, isDeleted: false, status: { $in: ["approved", "sold"] } },
    { $inc: { views: 1 } },
    { returnDocument: "after" },
  );
  if (!listing) throw new AppError(404, "Listing not found");

  const [category, seller, rating] = await Promise.all([
    (await categoriesCol()).findOne({ _id: listing.categoryId }, { projection: { name: 1, slug: 1 } }),
    (await usersCol()).findOne(
      { _id: listing.sellerId },
      { projection: { name: 1, image: 1, businessName: 1, sellerStatus: 1, createdAt: 1 } },
    ),
    getSellerRatingSummary(listing.sellerId),
  ]);
  return { ...listing, category, seller: seller ? { ...seller, rating } : null };
}

// ---------- Seller ----------

export async function createListing(seller: AuthUser, input: CreateListingInput) {
  const categoryId = await assertActiveCategory(input.categoryId);
  const now = new Date();
  const doc: Omit<ListingDoc, "_id"> = {
    title: input.title,
    description: input.description,
    images: input.images,
    price: input.price,
    categoryId,
    condition: input.condition,
    location: input.location,
    sellerId: new ObjectId(seller.id),
    status: "pending",
    isFeatured: false,
    views: 0,
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
  };
  const { insertedId } = await (await listingsCol()).insertOne(doc as ListingDoc);
  return { ...doc, _id: insertedId };
}

export async function listMyListings(seller: AuthUser, query: SellerListQuery) {
  const { page, limit, status } = query;
  const filter: Filter<ListingDoc> = { sellerId: new ObjectId(seller.id), isDeleted: false };
  if (status) filter.status = status;

  const col = await listingsCol();
  const [items, total] = await Promise.all([
    col
      .find(filter, {
        projection: { title: 1, price: 1, status: 1, views: 1, images: 1, isFeatured: 1, rejectionReason: 1, createdAt: 1 },
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    col.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(total, page, limit) };
}

export async function getMyListing(seller: AuthUser, id: string) {
  const listing = await (await listingsCol()).findOne({
    _id: toObjectId(id, "listing id"),
    sellerId: new ObjectId(seller.id),
    isDeleted: false,
  });
  if (!listing) throw new AppError(404, "Listing not found");
  return listing;
}

export async function updateMyListing(seller: AuthUser, id: string, input: UpdateListingInput) {
  const col = await listingsCol();
  const _id = toObjectId(id, "listing id");
  const sellerId = new ObjectId(seller.id);

  const existing = await col.findOne({ _id, sellerId, isDeleted: false });
  if (!existing) throw new AppError(404, "Listing not found");
  if (existing.status === "sold") throw new AppError(409, "Sold listings cannot be edited");

  const locksCoreFields =
    input.title !== undefined || input.price !== undefined || input.images !== undefined;
  if (locksCoreFields) {
    const hasActiveReservation =
      existing.reservedUntil && existing.reservedUntil.getTime() > Date.now();
    const activeOrder = await (await ordersCol()).findOne({
      listingId: _id,
      status: { $nin: ["cancelled", "refunded"] },
    });
    if (hasActiveReservation || activeOrder) {
      throw new AppError(
        409,
        "Title, price, and images cannot be changed while this listing has an active reservation or order",
      );
    }
  }

  const { categoryId, ...rest } = input;
  const set: Partial<ListingDoc> = { ...rest, updatedAt: new Date() };
  if (categoryId !== undefined) set.categoryId = await assertActiveCategory(categoryId);

  // Any edit sends an approved or rejected listing back through moderation.
  if (existing.status !== "pending") {
    set.status = "pending";
    set.isFeatured = false;
  }

  const updated = await col.findOneAndUpdate(
    { _id, sellerId },
    { $set: set, $unset: { rejectionReason: "" } },
    { returnDocument: "after" },
  );
  return updated;
}

export async function deleteMyListing(seller: AuthUser, id: string) {
  const now = new Date();
  const result = await (await listingsCol()).updateOne(
    {
      _id: toObjectId(id, "listing id"),
      sellerId: new ObjectId(seller.id),
      isDeleted: false,
      status: { $ne: "sold" },
    },
    { $set: { isDeleted: true, deletedAt: now, isFeatured: false, updatedAt: now } },
  );
  if (result.matchedCount === 0) {
    throw new AppError(404, "Listing not found, or it is sold and kept for records");
  }
}

// ---------- Admin ----------

export async function adminListListings(query: AdminListQuery) {
  const { page, limit, sort, q, status, featured } = query;
  const match: Filter<ListingDoc> = { isDeleted: false };
  if (status) match.status = status;
  if (featured) match.isFeatured = featured === "true";
  if (q) match.title = { $regex: escapeRegex(q), $options: "i" };

  const col = await listingsCol();
  const [items, total] = await Promise.all([
    col
      .aggregate([
        { $match: match },
        { $sort: SORT_STAGES[sort] },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
        { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
        { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            title: 1, price: 1, status: 1, views: 1, isFeatured: 1, condition: 1,
            location: 1, images: 1, rejectionReason: 1, createdAt: 1,
            category: { _id: "$category._id", name: "$category.name" },
            seller: { _id: "$seller._id", name: "$seller.name", email: "$seller.email" },
          },
        },
      ])
      .toArray(),
    col.countDocuments(match),
  ]);
  return { items, meta: pageMeta(total, page, limit) };
}

export async function approveListing(id: string) {
  const listing = await (await listingsCol()).findOneAndUpdate(
    { _id: toObjectId(id, "listing id"), isDeleted: false, status: { $in: ["pending", "rejected"] } },
    { $set: { status: "approved", updatedAt: new Date() }, $unset: { rejectionReason: "" } },
    { returnDocument: "after" },
  );
  if (!listing) throw new AppError(409, "Only pending or rejected listings can be approved");

  await notify({
    userId: listing.sellerId,
    type: "listing_approved",
    title: "Listing approved",
    message: `Your listing "${listing.title}" is now live.`,
    link: `/listings/${listing._id.toHexString()}`,
  });
  return listing;
}

export async function rejectListing(id: string, reason: string) {
  const listing = await (await listingsCol()).findOneAndUpdate(
    { _id: toObjectId(id, "listing id"), isDeleted: false, status: { $in: ["pending", "approved"] } },
    { $set: { status: "rejected", rejectionReason: reason, isFeatured: false, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!listing) throw new AppError(409, "Only pending or approved listings can be rejected");

  await notify({
    userId: listing.sellerId,
    type: "listing_rejected",
    title: "Listing rejected",
    message: `Your listing "${listing.title}" was rejected: ${reason}`,
    link: "/dashboard/seller/listings",
  });
  return listing;
}

export async function setListingFeatured(id: string, isFeatured: boolean) {
  const listing = await (await listingsCol()).findOneAndUpdate(
    { _id: toObjectId(id, "listing id"), isDeleted: false, status: "approved" },
    { $set: { isFeatured, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!listing) throw new AppError(409, "Only approved listings can be featured");
  return listing;
}

export async function adminRemoveListing(id: string) {
  const now = new Date();
  const listing = await (await listingsCol()).findOneAndUpdate(
    { _id: toObjectId(id, "listing id"), isDeleted: false },
    { $set: { isDeleted: true, deletedAt: now, isFeatured: false, updatedAt: now } },
    { returnDocument: "after" },
  );
  if (!listing) throw new AppError(404, "Listing not found");

  await notify({
    userId: listing.sellerId,
    type: "listing_removed",
    title: "Listing removed",
    message: `Your listing "${listing.title}" was removed by an administrator.`,
  });
}