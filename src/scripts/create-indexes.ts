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

console.log("Indexes are ready.");
process.exit(0);