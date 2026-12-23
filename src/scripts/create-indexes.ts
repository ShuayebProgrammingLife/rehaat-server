import { getDb } from "../lib/db.js";

const db = await getDb();

await db.collection("users").createIndex({ email: 1 }, { unique: true });

await db.collection("categories").createIndexes([
  { key: { slug: 1 }, unique: true },
  { key: { name: 1 }, unique: true },
]);

await db.collection("listings").createIndexes([
  { key: { title: "text", description: "text" }, name: "listing_text" },
  { key: { status: 1, isDeleted: 1, createdAt: -1 } },
  { key: { categoryId: 1, status: 1 } },
  { key: { sellerId: 1, createdAt: -1 } },
  { key: { price: 1 } },
  { key: { views: -1 } },
]);

await db.collection("notifications").createIndex({ userId: 1, createdAt: -1 });

await db.collection("sellerApplications").createIndexes([
  {
    key: { userId: 1 },
    unique: true,
    partialFilterExpression: { status: "pending" },
    name: "one_pending_application_per_user",
  },
  { key: { status: 1, createdAt: -1 } },
  { key: { userId: 1, createdAt: -1 } },
]);

await db.collection("orders").createIndexes([
  { key: { buyerId: 1, createdAt: -1 } },
  { key: { sellerId: 1, createdAt: -1 } },
  { key: { listingId: 1 } },
  { key: { status: 1, createdAt: -1 } },
  { key: { paymentStatus: 1, status: 1, createdAt: -1 } },
]);

await db.collection("payments").createIndexes([
  { key: { transactionId: 1 }, unique: true },
  { key: { orderId: 1, createdAt: -1 } },
]);

await db.collection("reviews").createIndexes([
  { key: { orderId: 1 }, unique: true },
  { key: { sellerId: 1, createdAt: -1 } },
  { key: { listingId: 1, createdAt: -1 } },
]);

console.log("Indexes are ready.");
process.exit(0);