import { ObjectId, type Document } from "mongodb";
import { ordersCol, reviewsCol } from "../../lib/collections.js";
import { toObjectId } from "../../lib/object-id.js";
import { pageMeta } from "../../lib/pagination.js";
import type { AuthUser } from "../../middleware/authenticate.js";
import { AppError } from "../../middleware/error.js";
import type { ReviewDoc } from "../../types/models.js";
import type { CreateReviewInput } from "./reviews.schema.js";

export async function createReview(buyer: AuthUser, input: CreateReviewInput) {
  const orderId = toObjectId(input.orderId, "order id");
  const buyerId = new ObjectId(buyer.id);

  const order = await (await ordersCol()).findOne({ _id: orderId, buyerId });
  if (!order) throw new AppError(404, "Order not found");
  if (order.status !== "delivered") {
    throw new AppError(409, "You can only review an order after it is delivered");
  }

  const doc: Omit<ReviewDoc, "_id"> = {
    orderId,
    reviewerId: buyerId,
    sellerId: order.sellerId,
    listingId: order.listingId,
    rating: input.rating,
    comment: input.comment,
    createdAt: new Date(),
  };

  try {
    const { insertedId } = await (await reviewsCol()).insertOne(doc as ReviewDoc);
    return { ...doc, _id: insertedId };
  } catch (err) {
    const dup = err as { code?: number };
    if (dup?.code === 11000) {
      throw new AppError(409, "You have already reviewed this order");
    }
    throw err;
  }
}

export async function listMyReviews(buyer: AuthUser, page: number, limit: number) {
  const filter = { reviewerId: new ObjectId(buyer.id) };
  const col = await reviewsCol();
  const [items, total] = await Promise.all([
    col
      .aggregate([
        { $match: filter },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
        { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            orderId: 1,
            rating: 1,
            comment: 1,
            createdAt: 1,
            listing: { _id: "$listing._id", title: "$listing.title", images: "$listing.images" },
          },
        },
      ])
      .toArray(),
    col.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(total, page, limit) };
}

async function listPublicReviews(match: Document, page: number, limit: number) {
  const col = await reviewsCol();
  const [items, total] = await Promise.all([
    col
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $lookup: { from: "users", localField: "reviewerId", foreignField: "_id", as: "reviewer" } },
        { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            rating: 1,
            comment: 1,
            createdAt: 1,
            reviewerFirstName: {
              $ifNull: [
                { $arrayElemAt: [{ $split: [{ $ifNull: ["$reviewer.name", "Buyer"] }, " "] }, 0] },
                "Buyer",
              ],
            },
          },
        },
      ])
      .toArray(),
    col.countDocuments(match),
  ]);
  return { items, meta: pageMeta(total, page, limit) };
}

export async function listListingReviews(listingId: string, page: number, limit: number) {
  return listPublicReviews({ listingId: toObjectId(listingId, "listing id") }, page, limit);
}

export async function listSellerReviews(sellerId: string, page: number, limit: number) {
  return listPublicReviews({ sellerId: toObjectId(sellerId, "seller id") }, page, limit);
}

export async function getSellerRatingSummary(sellerId: ObjectId) {
  const [row] = await (await reviewsCol())
    .aggregate([
      { $match: { sellerId } },
      {
        $group: {
          _id: "$sellerId",
          average: { $avg: "$rating" },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();
  return {
    average: row?.average ? Math.round(row.average * 10) / 10 : 0,
    count: (row?.count as number | undefined) ?? 0,
  };
}

export async function adminListReviews(page: number, limit: number) {
  const col = await reviewsCol();
  const [items, total] = await Promise.all([
    col
      .aggregate([
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $lookup: { from: "users", localField: "reviewerId", foreignField: "_id", as: "reviewer" } },
        { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
        { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
        { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            orderId: 1,
            rating: 1,
            comment: 1,
            createdAt: 1,
            reviewer: { _id: "$reviewer._id", name: "$reviewer.name", email: "$reviewer.email" },
            seller: { _id: "$seller._id", name: "$seller.name" },
            listing: { _id: "$listing._id", title: "$listing.title" },
          },
        },
      ])
      .toArray(),
    col.countDocuments({}),
  ]);
  return { items, meta: pageMeta(total, page, limit) };
}

export async function adminDeleteReview(id: string) {
  const _id = toObjectId(id, "review id");
  const { deletedCount } = await (await reviewsCol()).deleteOne({ _id });
  if (!deletedCount) throw new AppError(404, "Review not found");
}
