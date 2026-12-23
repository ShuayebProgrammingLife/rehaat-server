import { ObjectId, type Document } from "mongodb";
import { sellerApplicationsCol, usersCol } from "../../lib/collections.js";
import { toObjectId } from "../../lib/object-id.js";
import { pageMeta } from "../../lib/pagination.js";
import { escapeRegex } from "../../lib/text.js";
import type { AuthUser } from "../../middleware/authenticate.js";
import { AppError } from "../../middleware/error.js";
import { notify } from "../notifications/notifications.service.js";
import type { AdminSellersQuery, AdminUsersQuery } from "./users.schema.js";

export async function adminListUsers(query: AdminUsersQuery) {
  const { page, limit, q, role } = query;
  const filter: Document = {};
  if (role) filter.role = role;
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const col = await usersCol();
  const [items, total] = await Promise.all([
    col
      .find(filter, {
        projection: {
          name: 1,
          email: 1,
          image: 1,
          role: 1,
          sellerStatus: 1,
          isBanned: 1,
          businessName: 1,
          createdAt: 1,
        },
      })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    col.countDocuments(filter),
  ]);

  return { items, meta: pageMeta(total, page, limit) };
}

export async function adminListSellers(query: AdminSellersQuery) {
  const { page, limit, q, status } = query;
  const match: Document = { role: "seller" };
  if (status) match.sellerStatus = status;
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    match.$or = [{ name: rx }, { email: rx }, { businessName: rx }];
  }

  const col = await usersCol();
  const [items, total] = await Promise.all([
    col
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        {
          $lookup: {
            from: "listings",
            let: { sid: "$_id" },
            pipeline: [
              { $match: { $expr: { $eq: ["$sellerId", "$$sid"] }, isDeleted: false } },
              { $count: "n" },
            ],
            as: "listingStats",
          },
        },
        {
          $lookup: {
            from: "orders",
            let: { sid: "$_id" },
            pipeline: [
              { $match: { $expr: { $eq: ["$sellerId", "$$sid"] } } },
              { $count: "n" },
            ],
            as: "orderStats",
          },
        },
        {
          $project: {
            name: 1,
            email: 1,
            image: 1,
            role: 1,
            sellerStatus: 1,
            isBanned: 1,
            businessName: 1,
            businessDescription: 1,
            createdAt: 1,
            listingCount: { $ifNull: [{ $first: "$listingStats.n" }, 0] },
            salesCount: { $ifNull: [{ $first: "$orderStats.n" }, 0] },
          },
        },
      ])
      .toArray(),
    col.countDocuments(match),
  ]);

  return { items, meta: pageMeta(total, page, limit) };
}

export async function adminSetUserBan(admin: AuthUser, id: string, isBanned: boolean) {
  const _id = toObjectId(id, "user id");
  if (admin.id === _id.toHexString()) {
    throw new AppError(400, "You cannot ban or unban your own account");
  }

  const col = await usersCol();
  const target = await col.findOne({ _id });
  if (!target) throw new AppError(404, "User not found");
  if (target.role === "admin") {
    throw new AppError(403, "Administrator accounts cannot be banned");
  }

  const updated = await col.findOneAndUpdate(
    { _id },
    { $set: { isBanned, updatedAt: new Date() } },
    { returnDocument: "after", projection: { name: 1, email: 1, role: 1, sellerStatus: 1, isBanned: 1 } },
  );
  return updated;
}

export async function adminPromoteToSeller(admin: AuthUser, id: string) {
  const _id = toObjectId(id, "user id");
  const col = await usersCol();
  const target = await col.findOne({ _id });
  if (!target) throw new AppError(404, "User not found");
  if (target.role === "admin") {
    throw new AppError(400, "Administrator accounts cannot be promoted to seller");
  }

  const now = new Date();
  const updated = await col.findOneAndUpdate(
    { _id },
    { $set: { role: "seller", sellerStatus: "approved", updatedAt: now } },
    { returnDocument: "after", projection: { name: 1, email: 1, role: 1, sellerStatus: 1, isBanned: 1 } },
  );

  // Record an approved sellerApplications entry for an auditable approval trail.
  const apps = await sellerApplicationsCol();
  await apps.insertOne({
    _id: new ObjectId(),
    userId: _id,
    businessName: String(target.businessName || `${target.name}'s Shop`),
    businessDescription: String(
      target.businessDescription || "Promoted to verified seller by an administrator.",
    ),
    nidOrDocument: "https://rehaat-web.vercel.app/admin-promoted",
    status: "approved",
    reviewedBy: new ObjectId(admin.id),
    reviewedAt: now,
    createdAt: now,
  });

  await notify({
    userId: _id,
    type: "seller_application_approved",
    title: "Promoted to seller",
    message: "An administrator promoted your account to a verified seller.",
    link: "/dashboard/seller",
  });

  return updated;
}
