import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { listingsCol, messagesCol } from "../../lib/collections.js";
import { toObjectId } from "../../lib/object-id.js";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { AppError } from "../../middleware/error.js";
import type { MessageDoc } from "../../types/models.js";

const sendMessageSchema = z.object({
  listingId: z.string().trim().min(1),
  receiverId: z.string().trim().min(1),
  text: z.string().trim().min(1, "Message cannot be empty").max(1000),
});

export const messagesRouter = Router();
messagesRouter.use(authenticate);

messagesRouter.get("/conversations", async (req, res) => {
  const me = new ObjectId(req.user!.id);
  const col = await messagesCol();
  const rows = await col
    .aggregate([
      { $match: { $or: [{ senderId: me }, { receiverId: me }] } },
      { $sort: { createdAt: -1 } },
      {
        $addFields: {
          otherUserId: { $cond: [{ $eq: ["$senderId", me] }, "$receiverId", "$senderId"] },
        },
      },
      {
        $group: {
          _id: { listingId: "$listingId", otherUserId: "$otherUserId" },
          lastMessage: { $first: "$text" },
          lastAt: { $first: "$createdAt" },
        },
      },
      { $sort: { lastAt: -1 } },
      { $limit: 50 },
      { $lookup: { from: "listings", localField: "_id.listingId", foreignField: "_id", as: "listing" } },
      { $lookup: { from: "users", localField: "_id.otherUserId", foreignField: "_id", as: "otherUser" } },
      { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$otherUser", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          listingId: "$_id.listingId",
          otherUserId: "$_id.otherUserId",
          lastMessage: 1,
          lastAt: 1,
          listingTitle: { $ifNull: ["$listing.title", "Listing"] },
          otherUserName: { $ifNull: ["$otherUser.name", "Member"] },
        },
      },
    ])
    .toArray();
  ok(res, rows, "Conversations");
});

messagesRouter.get("/:listingId/:otherUserId", async (req, res) => {
  const me = new ObjectId(req.user!.id);
  const listingId = toObjectId(req.params.listingId, "listing id");
  const other = toObjectId(req.params.otherUserId, "user id");

  const items = await (await messagesCol())
    .find({
      listingId,
      $or: [
        { senderId: me, receiverId: other },
        { senderId: other, receiverId: me },
      ],
    })
    .sort({ createdAt: 1 })
    .limit(100)
    .toArray();
  ok(res, items, "Messages");
});

messagesRouter.post("/", async (req, res) => {
  const input = sendMessageSchema.parse(req.body);
  const senderId = new ObjectId(req.user!.id);
  const listingId = toObjectId(input.listingId, "listing id");
  const receiverId = toObjectId(input.receiverId, "receiver id");

  if (senderId.equals(receiverId)) {
    throw new AppError(400, "You cannot message yourself");
  }

  const listing = await (await listingsCol()).findOne({ _id: listingId, isDeleted: false });
  if (!listing) throw new AppError(404, "Listing not found");

  const doc: Omit<MessageDoc, "_id"> = {
    listingId,
    senderId,
    receiverId,
    text: input.text,
    createdAt: new Date(),
  };
  const { insertedId } = await (await messagesCol()).insertOne(doc as MessageDoc);
  ok(res, { ...doc, _id: insertedId }, "Message sent", undefined, 201);
});
