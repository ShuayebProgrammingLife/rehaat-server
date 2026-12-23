import { ObjectId } from "mongodb";
import { categoriesCol, listingsCol, ordersCol, paymentsCol } from "../../lib/collections.js";
import { toObjectId } from "../../lib/object-id.js";
import { pageMeta } from "../../lib/pagination.js";
import type { AuthUser } from "../../middleware/authenticate.js";
import { AppError } from "../../middleware/error.js";
import type { OrderDoc, PaymentDoc } from "../../types/models.js";
import { notify } from "../notifications/notifications.service.js";
import type { PaymentGateway, VerificationResult } from "../payments/gateway.js";
import type { CreateOrderInput, OrderListQuery } from "./orders.schema.js";

const RESERVATION_MS = 30 * 60 * 1000;

export async function createOrderWithCheckout(
  buyer: AuthUser,
  input: CreateOrderInput,
  gateway: PaymentGateway,
) {
  if (buyer.role === "admin") {
    throw new AppError(403, "Administrators cannot place orders");
  }

  const listingId = toObjectId(input.listingId, "listing id");
  const buyerId = new ObjectId(buyer.id);
  const now = new Date();
  const reservedUntil = new Date(now.getTime() + RESERVATION_MS);

  // Atomically reserve the listing so two buyers cannot buy it at the same time.
  const listing = await (await listingsCol()).findOneAndUpdate(
    {
      _id: listingId,
      status: "approved",
      isDeleted: false,
      $or: [{ reservedUntil: { $exists: false } }, { reservedUntil: { $lte: now } }],
    },
    { $set: { reservedBy: buyerId, reservedUntil, updatedAt: now } },
    { returnDocument: "after" },
  );

  if (!listing) {
    throw new AppError(409, "This item is no longer available");
  }
  if (listing.sellerId.equals(buyerId)) {
    // Release reservation if buyer tried to purchase their own listing.
    await (await listingsCol()).updateOne(
      { _id: listingId, reservedBy: buyerId },
      { $unset: { reservedBy: "", reservedUntil: "" } },
    );
    throw new AppError(403, "You cannot buy your own listing");
  }

  const category = await (await categoriesCol()).findOne(
    { _id: listing.categoryId },
    { projection: { name: 1 } },
  );

  const orderDoc: Omit<OrderDoc, "_id"> = {
    buyerId,
    sellerId: listing.sellerId,
    listingId,
    snapshot: {
      title: listing.title,
      price: listing.price,
      image: listing.images[0] ?? "",
      categoryName: category?.name ?? "Uncategorized",
    },
    // Always trust the database price, never any client-supplied amount.
    amount: listing.price,
    currency: "bdt",
    status: "pending",
    paymentStatus: "unpaid",
    shippingAddress: input.shippingAddress,
    reservedUntil,
    timeline: [{ status: "pending", at: now }],
    createdAt: now,
    updatedAt: now,
  };

  const orders = await ordersCol();
  const { insertedId } = await orders.insertOne(orderDoc as OrderDoc);
  const order: OrderDoc = { ...orderDoc, _id: insertedId };

  try {
    const checkout = await gateway.createCheckout(order);
    await orders.updateOne(
      { _id: insertedId },
      { $set: { checkoutSessionId: checkout.sessionId, updatedAt: new Date() } },
    );
    return {
      order: { ...order, checkoutSessionId: checkout.sessionId },
      redirectUrl: checkout.redirectUrl,
    };
  } catch (err) {
    // Release reservation and mark order cancelled if checkout initiation fails.
    await releaseOrderReservation(insertedId, "cancelled");
    throw err;
  }
}

export async function retryOrderPayment(
  buyer: AuthUser,
  orderId: string,
  gateway: PaymentGateway,
) {
  const _id = toObjectId(orderId, "order id");
  const buyerId = new ObjectId(buyer.id);
  const order = await (await ordersCol()).findOne({ _id, buyerId });
  if (!order) throw new AppError(404, "Order not found");
  if (order.paymentStatus === "paid") throw new AppError(409, "Order is already paid");
  if (order.status !== "pending") throw new AppError(409, "Cancelled or invalid orders cannot be paid");
  if (order.reservedUntil.getTime() <= Date.now()) {
    throw new AppError(409, "Order reservation has expired");
  }

  const checkout = await gateway.createCheckout(order);
  await (await ordersCol()).updateOne(
    { _id },
    { $set: { checkoutSessionId: checkout.sessionId, updatedAt: new Date() } },
  );
  return { order: { ...order, checkoutSessionId: checkout.sessionId }, redirectUrl: checkout.redirectUrl };
}

export async function markOrderPaid(orderId: string, verification: VerificationResult) {
  const _id = toObjectId(orderId, "order id");
  const orders = await ordersCol();
  const payments = await paymentsCol();

  const order = await orders.findOne({ _id });
  if (!order) throw new AppError(404, "Order not found");

  if (order.paymentStatus === "paid") {
    const existing = await payments.findOne({ orderId: _id, status: "paid" });
    return { order, payment: existing, alreadyPaid: true };
  }
  if (order.status === "cancelled" || order.status === "refunded") {
    throw new AppError(409, "Cancelled or refunded orders cannot be marked paid");
  }
  if (!verification.paid) {
    throw new AppError(400, "Payment is not completed");
  }
  if (verification.amount !== order.amount || verification.currency.toLowerCase() !== order.currency.toLowerCase()) {
    throw new AppError(400, "Payment amount or currency does not match the order");
  }

  const existingTx = await payments.findOne({ transactionId: verification.transactionId });
  if (existingTx) {
    if (existingTx.orderId.equals(_id)) {
      return { order, payment: existingTx, alreadyPaid: true };
    }
    throw new AppError(409, "Duplicate transaction ID");
  }

  const now = new Date();
  const paymentDoc: Omit<PaymentDoc, "_id"> = {
    orderId: _id,
    transactionId: verification.transactionId,
    amount: verification.amount,
    currency: verification.currency.toLowerCase(),
    method: verification.method,
    status: "paid",
    gatewayResponse: verification.gatewayResponse,
    createdAt: now,
  };

  let insertedPayment: PaymentDoc;
  try {
    const { insertedId } = await payments.insertOne(paymentDoc as PaymentDoc);
    insertedPayment = { ...paymentDoc, _id: insertedId };
  } catch (err) {
    const dup = err as { code?: number };
    if (dup?.code === 11000) {
      const existing = await payments.findOne({ transactionId: verification.transactionId });
      if (existing?.orderId.equals(_id)) {
        return { order, payment: existing, alreadyPaid: true };
      }
      throw new AppError(409, "Duplicate transaction ID");
    }
    throw err;
  }

  const updatedOrder = await orders.findOneAndUpdate(
    { _id, paymentStatus: { $ne: "paid" } },
    {
      $set: { paymentStatus: "paid", status: "confirmed", updatedAt: now },
      $push: { timeline: { status: "confirmed", at: now } },
    },
    { returnDocument: "after" },
  );

  await (await listingsCol()).updateOne(
    { _id: order.listingId },
    { $set: { status: "sold", updatedAt: now }, $unset: { reservedBy: "", reservedUntil: "" } },
  );

  await Promise.all([
    notify({
      userId: order.buyerId,
      type: "payment_success",
      title: "Payment successful",
      message: `Your payment for "${order.snapshot.title}" was confirmed.`,
      link: `/dashboard/user/orders/${order._id.toHexString()}`,
    }),
    notify({
      userId: order.sellerId,
      type: "order_placed",
      title: "New order received",
      message: `You received a confirmed order for "${order.snapshot.title}".`,
      link: "/dashboard/seller/sales",
    }),
  ]);

  return { order: updatedOrder ?? order, payment: insertedPayment, alreadyPaid: false };
}

export async function releaseOrderReservation(orderId: ObjectId, reason: "cancelled" | "failed") {
  const orders = await ordersCol();
  const order = await orders.findOne({ _id: orderId });
  if (!order || order.paymentStatus === "paid") return null;

  const now = new Date();
  await orders.updateOne(
    { _id: orderId, paymentStatus: { $ne: "paid" } },
    {
      $set: {
        status: "cancelled",
        paymentStatus: reason === "failed" ? "failed" : order.paymentStatus,
        updatedAt: now,
      },
      $push: { timeline: { status: "cancelled", at: now } },
    },
  );

  await (await listingsCol()).updateOne(
    { _id: order.listingId, reservedBy: order.buyerId, status: "approved" },
    { $unset: { reservedBy: "", reservedUntil: "" }, $set: { updatedAt: now } },
  );
  return order;
}

export async function listMyOrders(user: AuthUser, query: OrderListQuery) {
  const { page, limit, status } = query;
  const filter: Record<string, unknown> = { buyerId: new ObjectId(user.id) };
  if (status) filter.status = status;
  const col = await ordersCol();
  const [items, total] = await Promise.all([
    col.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    col.countDocuments(filter),
  ]);
  return { items, meta: pageMeta(total, page, limit) };
}

export async function getMyOrder(user: AuthUser, id: string) {
  const _id = toObjectId(id, "order id");
  const userId = new ObjectId(user.id);
  const order = await (await ordersCol()).findOne({
    _id,
    ...(user.role === "admin" ? {} : { $or: [{ buyerId: userId }, { sellerId: userId }] }),
  });
  if (!order) throw new AppError(404, "Order not found");
  return order;
}
