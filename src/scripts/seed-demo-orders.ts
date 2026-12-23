import { ObjectId } from "mongodb";
import { listingsCol, ordersCol, paymentsCol, usersCol } from "../lib/collections.js";
import type { OrderDoc, PaymentDoc } from "../types/models.js";

// Development-only script to seed sample orders and payments for analytics testing.
if (process.env.NODE_ENV === "production") {
  console.error("seed-demo-orders.ts is for development only.");
  process.exit(1);
}

const [users, listings] = await Promise.all([usersCol(), listingsCol()]);
const buyer = await users.findOne({ role: "user" });
const sampleListings = await listings.find({ status: "approved", isDeleted: false }).limit(3).toArray();

if (!buyer || sampleListings.length === 0) {
  console.error("Need at least one user and approved listings. Run db:seed:demo first.");
  process.exit(1);
}

const orders = await ordersCol();
const payments = await paymentsCol();
const now = Date.now();
let created = 0;

for (const [idx, listing] of sampleListings.entries()) {
  const createdAt = new Date(now - (idx + 1) * 15 * 24 * 60 * 60 * 1000);
  const orderId = new ObjectId();
  const orderDoc: OrderDoc = {
    _id: orderId,
    buyerId: buyer._id,
    sellerId: listing.sellerId,
    listingId: listing._id,
    snapshot: {
      title: listing.title,
      price: listing.price,
      image: listing.images[0] ?? "",
      categoryName: "Demo",
    },
    amount: listing.price,
    currency: "bdt",
    status: idx === 0 ? "delivered" : "confirmed",
    paymentStatus: "paid",
    shippingAddress: {
      fullName: String(buyer.name || "Demo Buyer"),
      phone: "01700000000",
      address: "Demo Road 1",
      city: "Dhaka",
    },
    reservedUntil: createdAt,
    timeline: [
      { status: "pending", at: createdAt },
      { status: "confirmed", at: createdAt },
    ],
    createdAt,
    updatedAt: createdAt,
  };

  const paymentDoc: PaymentDoc = {
    _id: new ObjectId(),
    orderId,
    transactionId: `demo_tx_${orderId.toHexString()}`,
    amount: listing.price,
    currency: "bdt",
    method: "stripe",
    status: "paid",
    gatewayResponse: { demo: true },
    createdAt,
  };

  await orders.insertOne(orderDoc);
  await payments.insertOne(paymentDoc);
  created++;
}

console.log(`Seeded ${created} demo orders and payments.`);
process.exit(0);
