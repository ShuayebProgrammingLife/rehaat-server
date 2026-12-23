import { ObjectId, type Filter } from "mongodb";
import { sellerApplicationsCol, usersCol } from "../../lib/collections.js";
import { toObjectId } from "../../lib/object-id.js";
import { pageMeta } from "../../lib/pagination.js";
import { escapeRegex } from "../../lib/text.js";
import type { AuthUser } from "../../middleware/authenticate.js";
import { AppError } from "../../middleware/error.js";
import type { SellerApplicationDoc } from "../../types/models.js";
import { notify } from "../notifications/notifications.service.js";
import type {
  AdminSellerApplicationQuery,
  CreateSellerApplicationInput,
} from "./seller-applications.schema.js";

export async function createSellerApplication(
  user: AuthUser,
  input: CreateSellerApplicationInput,
) {
  if (user.role === "admin") {
    throw new AppError(403, "Administrators cannot apply to become sellers");
  }
  if (user.sellerStatus === "approved") {
    throw new AppError(409, "Your seller account is already approved");
  }

  const userId = new ObjectId(user.id);
  const col = await sellerApplicationsCol();

  const existingPending = await col.findOne({ userId, status: "pending" });
  if (existingPending) {
    throw new AppError(409, "You already have a pending seller application");
  }

  const doc: Omit<SellerApplicationDoc, "_id"> = {
    userId,
    businessName: input.businessName,
    businessDescription: input.businessDescription,
    nidOrDocument: input.nidOrDocument,
    status: "pending",
    createdAt: new Date(),
  };

  const { insertedId } = await col.insertOne(doc as SellerApplicationDoc);

  // Copy business fields to users doc; if seller was rejected, reset sellerStatus to pending.
  const userUpdate: Record<string, unknown> = {
    businessName: input.businessName,
    businessDescription: input.businessDescription,
    updatedAt: new Date(),
  };
  if (user.role === "seller") {
    userUpdate.sellerStatus = "pending";
  }
  await (await usersCol()).updateOne({ _id: userId }, { $set: userUpdate });

  return { ...doc, _id: insertedId };
}

export async function getMyLatestApplication(user: AuthUser) {
  const userId = new ObjectId(user.id);
  const col = await sellerApplicationsCol();
  return col.findOne({ userId }, { sort: { createdAt: -1, _id: -1 } });
}

export async function adminListSellerApplications(query: AdminSellerApplicationQuery) {
  const { page, limit, status, q } = query;
  const match: Filter<SellerApplicationDoc> = {};
  if (status) match.status = status;

  const col = await sellerApplicationsCol();
  const basePipeline = [
    { $match: match },
    { $lookup: { from: "users", localField: "userId", foreignField: "_id", as: "applicant" } },
    { $unwind: { path: "$applicant", preserveNullAndEmptyArrays: true } },
    ...(q
      ? [
          {
            $match: {
              $or: [
                { businessName: { $regex: escapeRegex(q), $options: "i" } },
                { "applicant.name": { $regex: escapeRegex(q), $options: "i" } },
                { "applicant.email": { $regex: escapeRegex(q), $options: "i" } },
              ],
            },
          },
        ]
      : []),
  ];

  const [items, countRows] = await Promise.all([
    col
      .aggregate([
        ...basePipeline,
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        {
          $project: {
            userId: 1,
            businessName: 1,
            businessDescription: 1,
            nidOrDocument: 1,
            status: 1,
            rejectionReason: 1,
            reviewedBy: 1,
            reviewedAt: 1,
            createdAt: 1,
            applicant: {
              _id: "$applicant._id",
              name: "$applicant.name",
              email: "$applicant.email",
              image: "$applicant.image",
              role: "$applicant.role",
              sellerStatus: "$applicant.sellerStatus",
              isBanned: "$applicant.isBanned",
            },
          },
        },
      ])
      .toArray(),
    col.aggregate([...basePipeline, { $count: "total" }]).toArray(),
  ]);

  const total = (countRows[0]?.total as number | undefined) ?? 0;
  return { items, meta: pageMeta(total, page, limit) };
}

export async function adminGetSellerApplication(id: string) {
  const _id = toObjectId(id, "application id");
  const [doc] = await (await sellerApplicationsCol())
    .aggregate([
      { $match: { _id } },
      { $lookup: { from: "users", localField: "userId", foreignField: "_id", as: "applicant" } },
      { $unwind: { path: "$applicant", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          userId: 1,
          businessName: 1,
          businessDescription: 1,
          nidOrDocument: 1,
          status: 1,
          rejectionReason: 1,
          reviewedBy: 1,
          reviewedAt: 1,
          createdAt: 1,
          applicant: {
            _id: "$applicant._id",
            name: "$applicant.name",
            email: "$applicant.email",
            image: "$applicant.image",
            role: "$applicant.role",
            sellerStatus: "$applicant.sellerStatus",
            isBanned: "$applicant.isBanned",
          },
        },
      },
    ])
    .toArray();
  if (!doc) throw new AppError(404, "Seller application not found");
  return doc;
}

export async function approveSellerApplication(admin: AuthUser, id: string) {
  const _id = toObjectId(id, "application id");
  const now = new Date();
  const application = await (await sellerApplicationsCol()).findOneAndUpdate(
    { _id, status: "pending" },
    {
      $set: { status: "approved", reviewedBy: new ObjectId(admin.id), reviewedAt: now },
      $unset: { rejectionReason: "" },
    },
    { returnDocument: "after" },
  );
  if (!application) throw new AppError(409, "Only pending applications can be approved");

  await (await usersCol()).updateOne(
    { _id: application.userId },
    {
      $set: {
        role: "seller",
        sellerStatus: "approved",
        businessName: application.businessName,
        businessDescription: application.businessDescription,
        updatedAt: now,
      },
    },
  );

  await notify({
    userId: application.userId,
    type: "seller_application_approved",
    title: "Seller application approved",
    message: `Congratulations! "${application.businessName}" is now approved. You can start creating listings.`,
    link: "/dashboard/seller",
  });

  return application;
}

export async function rejectSellerApplication(admin: AuthUser, id: string, reason: string) {
  const _id = toObjectId(id, "application id");
  const now = new Date();
  const application = await (await sellerApplicationsCol()).findOneAndUpdate(
    { _id, status: "pending" },
    {
      $set: {
        status: "rejected",
        rejectionReason: reason,
        reviewedBy: new ObjectId(admin.id),
        reviewedAt: now,
      },
    },
    { returnDocument: "after" },
  );
  if (!application) throw new AppError(409, "Only pending applications can be rejected");

  const users = await usersCol();
  const applicant = await users.findOne({ _id: application.userId });
  const isSeller = applicant?.role === "seller";

  if (isSeller) {
    await users.updateOne(
      { _id: application.userId },
      { $set: { sellerStatus: "rejected", updatedAt: now } },
    );
  }

  await notify({
    userId: application.userId,
    type: "seller_application_rejected",
    title: "Seller application rejected",
    message: `Your seller application was rejected: ${reason}`,
    link: isSeller ? "/dashboard/seller" : "/dashboard/user/become-seller",
  });

  return application;
}
