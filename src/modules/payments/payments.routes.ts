import express, { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { env } from "../../config/env.js";
import { ordersCol, paymentsCol } from "../../lib/collections.js";
import { pageMeta, paginationSchema } from "../../lib/pagination.js";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { AppError } from "../../middleware/error.js";
import { markOrderPaid, releaseOrderReservation } from "../orders/orders.service.js";
import { getStripeGateway, SslCommerzGateway } from "./gateway.js";

// Webhook router MUST be mounted BEFORE app.use(express.json()).
export const stripeWebhookRouter = Router();

stripeWebhookRouter.post(
  "/stripe/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const signature = req.headers["stripe-signature"];
    if (typeof signature !== "string" || !env.STRIPE_WEBHOOK_SECRET) {
      throw new AppError(400, "Missing webhook signature or secret");
    }

    const gateway = getStripeGateway();
    let event;
    try {
      event = gateway.constructWebhookEvent(
        req.body as Buffer,
        signature,
        env.STRIPE_WEBHOOK_SECRET,
      );
    } catch {
      throw new AppError(400, "Invalid Stripe webhook signature");
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const orderId = session.metadata?.orderId ?? session.client_reference_id;
      if (orderId && session.payment_status === "paid") {
        const verification = await gateway.verifySession(session.id);
        await markOrderPaid(orderId, verification);
      }
    } else if (event.type === "checkout.session.expired") {
      const session = event.data.object;
      const orderId = session.metadata?.orderId ?? session.client_reference_id;
      if (orderId && ObjectId.isValid(orderId)) {
        await releaseOrderReservation(new ObjectId(orderId), "failed");
      }
    }

    res.json({ received: true });
  },
);

export const sslcommerzCallbackRouter = Router();
sslcommerzCallbackRouter.use(express.urlencoded({ extended: true }));

function clientBaseUrl() {
  return env.CLIENT_URL.split(",")[0].trim().replace(/\/$/, "");
}

sslcommerzCallbackRouter.post("/sslcommerz/success", async (req, res) => {
  const orderId = String(req.query.order ?? req.body?.value_a ?? "").trim();
  const valId = String(req.body?.val_id ?? "").trim();
  if (!orderId || !valId || !env.SSLCOMMERZ_STORE_ID || !env.SSLCOMMERZ_STORE_PASSWORD) {
    return res.redirect(302, `${clientBaseUrl()}/checkout/failed`);
  }

  try {
    const gateway = new SslCommerzGateway(
      env.SSLCOMMERZ_STORE_ID,
      env.SSLCOMMERZ_STORE_PASSWORD,
      env.SSLCOMMERZ_IS_LIVE === "true",
    );
    const verification = await gateway.verifySession(valId);
    await markOrderPaid(orderId, verification);
    return res.redirect(302, `${clientBaseUrl()}/checkout/success?order=${encodeURIComponent(orderId)}`);
  } catch {
    return res.redirect(302, `${clientBaseUrl()}/checkout/failed`);
  }
});

sslcommerzCallbackRouter.post("/sslcommerz/ipn", async (req, res) => {
  const orderId = String(req.query.order ?? req.body?.value_a ?? "").trim();
  const valId = String(req.body?.val_id ?? "").trim();
  if (orderId && valId && env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD) {
    try {
      const gateway = new SslCommerzGateway(
        env.SSLCOMMERZ_STORE_ID,
        env.SSLCOMMERZ_STORE_PASSWORD,
        env.SSLCOMMERZ_IS_LIVE === "true",
      );
      const verification = await gateway.verifySession(valId);
      await markOrderPaid(orderId, verification);
    } catch {
      // IPN errors are ignored after logging
    }
  }
  res.json({ received: true });
});

sslcommerzCallbackRouter.post("/sslcommerz/fail", async (req, res) => {
  const orderId = String(req.query.order ?? "").trim();
  if (orderId && ObjectId.isValid(orderId)) {
    await releaseOrderReservation(new ObjectId(orderId), "failed");
  }
  res.redirect(302, `${clientBaseUrl()}/checkout/failed`);
});

sslcommerzCallbackRouter.post("/sslcommerz/cancel", async (req, res) => {
  const orderId = String(req.query.order ?? "").trim();
  if (orderId && ObjectId.isValid(orderId)) {
    await releaseOrderReservation(new ObjectId(orderId), "cancelled");
  }
  res.redirect(302, `${clientBaseUrl()}/checkout/cancelled?order=${encodeURIComponent(orderId)}`);
});

export const paymentsRouter = Router();
paymentsRouter.use(authenticate);

paymentsRouter.get("/confirm", async (req, res) => {
  const { session_id: sessionId } = z
    .object({ session_id: z.string().trim().min(1) })
    .parse(req.query);

  const gateway = getStripeGateway();
  const verification = await gateway.verifySession(sessionId);
  if (!verification.paid) {
    throw new AppError(409, "Payment has not been completed yet");
  }

  const order = await (await ordersCol()).findOne({
    checkoutSessionId: sessionId,
    buyerId: new ObjectId(req.user!.id),
  });
  if (!order) throw new AppError(404, "Order not found for this payment session");

  const result = await markOrderPaid(order._id.toHexString(), verification);
  ok(res, result, "Payment confirmed");
});

paymentsRouter.get("/", async (req, res) => {
  const { page, limit } = paginationSchema.parse(req.query);
  const userId = new ObjectId(req.user!.id);

  const orderIds = (
    await (await ordersCol())
      .find({ $or: [{ buyerId: userId }, { sellerId: userId }] }, { projection: { _id: 1 } })
      .toArray()
  ).map((o) => o._id);

  const col = await paymentsCol();
  const filter = { orderId: { $in: orderIds } };
  const [items, total] = await Promise.all([
    col.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    col.countDocuments(filter),
  ]);
  ok(res, items, "Payments", pageMeta(total, page, limit));
});
