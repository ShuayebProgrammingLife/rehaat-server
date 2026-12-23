import { Router } from "express";
import { ObjectId, type Document } from "mongodb";
import { z } from "zod";
import { ordersCol, paymentsCol } from "../../lib/collections.js";
import { toObjectId } from "../../lib/object-id.js";
import { pageMeta, paginationSchema } from "../../lib/pagination.js";
import { ok } from "../../lib/response.js";
import { escapeRegex } from "../../lib/text.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/authorize.js";
import { ORDER_STATUSES, PAYMENT_STATUSES } from "../../types/models.js";

export const adminOrdersRouter = Router();
adminOrdersRouter.use(authenticate, requireRole("admin"));

const adminOrdersQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
});

adminOrdersRouter.get("/orders", async (req, res) => {
  const { page, limit, q, status, paymentStatus, from, to } = adminOrdersQuerySchema.parse(req.query);
  const match: Document = {};
  if (status) match.status = status;
  if (paymentStatus) match.paymentStatus = paymentStatus;
  if (from || to) {
    const createdAt: { $gte?: Date; $lte?: Date } = {};
    if (from) createdAt.$gte = new Date(from);
    if (to) createdAt.$lte = new Date(to);
    match.createdAt = createdAt;
  }

  const searchStages: Document[] = q
    ? [
        {
          $match: {
            $or: [
              ...(ObjectId.isValid(q) ? [{ _id: new ObjectId(q) }] : []),
              { "snapshot.title": { $regex: escapeRegex(q), $options: "i" } },
              { "buyer.name": { $regex: escapeRegex(q), $options: "i" } },
              { "buyer.email": { $regex: escapeRegex(q), $options: "i" } },
              { "seller.name": { $regex: escapeRegex(q), $options: "i" } },
              { "seller.email": { $regex: escapeRegex(q), $options: "i" } },
            ],
          },
        },
      ]
    : [];

  const basePipeline: Document[] = [
    { $match: match },
    { $lookup: { from: "users", localField: "buyerId", foreignField: "_id", as: "buyer" } },
    { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
    { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
    ...searchStages,
  ];

  const col = await ordersCol();
  const [items, countRows] = await Promise.all([
    col
      .aggregate([
        ...basePipeline,
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        {
          $project: {
            amount: 1,
            currency: 1,
            status: 1,
            paymentStatus: 1,
            snapshot: 1,
            shippingAddress: 1,
            refundRequest: 1,
            timeline: 1,
            createdAt: 1,
            buyer: { _id: "$buyer._id", name: "$buyer.name", email: "$buyer.email" },
            seller: { _id: "$seller._id", name: "$seller.name", email: "$seller.email" },
          },
        },
      ])
      .toArray(),
    col.aggregate([...basePipeline, { $count: "total" }]).toArray(),
  ]);

  const total = (countRows[0]?.total as number | undefined) ?? 0;
  ok(res, items, "Admin orders", pageMeta(total, page, limit));
});

adminOrdersRouter.get("/users/:id/orders", async (req, res) => {
  const userId = toObjectId(req.params.id, "user id");
  const { page, limit } = paginationSchema.parse(req.query);
  const filter = { $or: [{ buyerId: userId }, { sellerId: userId }] };
  const col = await ordersCol();
  const [items, total] = await Promise.all([
    col.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    col.countDocuments(filter),
  ]);
  ok(res, items, "User orders", pageMeta(total, page, limit));
});

const adminTransactionsQuerySchema = paginationSchema.extend({
  status: z.enum(["pending", "paid", "failed", "refunded"]).optional(),
  method: z.string().trim().max(40).optional(),
});

adminOrdersRouter.get("/transactions", async (req, res) => {
  const { page, limit, status, method } = adminTransactionsQuerySchema.parse(req.query);
  const match: Document = {};
  if (status) match.status = status;
  if (method) match.method = method;

  const col = await paymentsCol();
  const [items, total, revenueRows] = await Promise.all([
    col
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "order" } },
        { $unwind: { path: "$order", preserveNullAndEmptyArrays: true } },
        { $lookup: { from: "users", localField: "order.buyerId", foreignField: "_id", as: "buyer" } },
        { $lookup: { from: "users", localField: "order.sellerId", foreignField: "_id", as: "seller" } },
        { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
        { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            transactionId: 1,
            orderId: 1,
            amount: 1,
            currency: 1,
            method: 1,
            status: 1,
            createdAt: 1,
            buyer: { _id: "$buyer._id", name: "$buyer.name", email: "$buyer.email" },
            seller: { _id: "$seller._id", name: "$seller.name", email: "$seller.email" },
          },
        },
      ])
      .toArray(),
    col.countDocuments(match),
    col
      .aggregate([
        {
          $group: {
            _id: null,
            paidTotal: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, "$amount", 0] } },
            refundedTotal: { $sum: { $cond: [{ $eq: ["$status", "refunded"] }, "$amount", 0] } },
          },
        },
      ])
      .toArray(),
  ]);

  const paidTotal = (revenueRows[0]?.paidTotal as number | undefined) ?? 0;
  const refundedTotal = (revenueRows[0]?.refundedTotal as number | undefined) ?? 0;
  ok(res, items, "Transactions", {
    ...pageMeta(total, page, limit),
    paidTotal,
    refundedTotal,
    netRevenue: paidTotal - refundedTotal,
  });
});
