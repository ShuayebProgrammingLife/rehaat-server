import { Router } from "express";
import { ObjectId } from "mongodb";
import { listingsCol, usersCol } from "../../lib/collections.js";
import { toObjectId } from "../../lib/object-id.js";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { AppError } from "../../middleware/error.js";

export const wishlistRouter = Router();
wishlistRouter.use(authenticate);

wishlistRouter.get("/", async (req, res) => {
  const userId = new ObjectId(req.user!.id);
  const user = await (await usersCol()).findOne({ _id: userId }, { projection: { wishlist: 1 } });
  const ids = (user?.wishlist ?? []) as ObjectId[];
  if (ids.length === 0) {
    return ok(res, [], "Wishlist");
  }

  const items = await (await listingsCol())
    .aggregate([
      { $match: { _id: { $in: ids }, status: "approved", isDeleted: false } },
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
    ])
    .toArray();

  ok(res, items, "Wishlist");
});

wishlistRouter.post("/:listingId", async (req, res) => {
  const listingId = toObjectId(req.params.listingId, "listing id");
  const listing = await (await listingsCol()).findOne({
    _id: listingId,
    status: "approved",
    isDeleted: false,
  });
  if (!listing) throw new AppError(404, "Listing not found");

  await (await usersCol()).updateOne(
    { _id: new ObjectId(req.user!.id) },
    { $addToSet: { wishlist: listingId } },
  );
  ok(res, { listingId: listingId.toHexString() }, "Added to wishlist");
});

wishlistRouter.delete("/:listingId", async (req, res) => {
  const listingId = toObjectId(req.params.listingId, "listing id");
  await (await usersCol()).updateOne(
    { _id: new ObjectId(req.user!.id) },
    { $pull: { wishlist: listingId } } as never,
  );
  ok(res, { listingId: listingId.toHexString() }, "Removed from wishlist");
});
