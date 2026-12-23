import { Router } from "express";
import { paginationSchema } from "../../lib/pagination.js";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireApprovedSeller, requireRole } from "../../middleware/authorize.js";
import { getPaymentGateway } from "../payments/gateway.js";
import {
  createOrderSchema,
  orderListQuerySchema,
  refundRequestSchema,
  rejectRefundSchema,
} from "./orders.schema.js";
import {
  adminApproveRefund,
  adminListRefundRequests,
  adminRejectRefund,
  createOrderWithCheckout,
  getMyOrder,
  listMyOrders,
  listSellerOrders,
  requestOrderRefund,
  retryOrderPayment,
  transitionOrderStatus,
} from "./orders.service.js";

export const ordersRouter = Router();
ordersRouter.use(authenticate);

ordersRouter.post("/", async (req, res) => {
  const input = createOrderSchema.parse(req.body);
  const gateway = getPaymentGateway();
  const result = await createOrderWithCheckout(req.user!, input, gateway);
  ok(res, result, "Order created", undefined, 201);
});

ordersRouter.get("/", async (req, res) => {
  const { items, meta } = await listMyOrders(req.user!, orderListQuerySchema.parse(req.query));
  ok(res, items, "Your orders", meta);
});

ordersRouter.get("/me", async (req, res) => {
  const { items, meta } = await listMyOrders(req.user!, orderListQuerySchema.parse(req.query));
  ok(res, items, "Your orders", meta);
});

ordersRouter.get("/:id", async (req, res) => {
  ok(res, await getMyOrder(req.user!, req.params.id), "Order");
});

ordersRouter.post("/:id/pay", async (req, res) => {
  const gateway = getPaymentGateway();
  const result = await retryOrderPayment(req.user!, req.params.id, gateway);
  ok(res, result, "Checkout created");
});

ordersRouter.patch("/:id/cancel", async (req, res) => {
  ok(res, await transitionOrderStatus(req.user!, req.params.id, "cancelled"), "Order cancelled");
});

ordersRouter.patch("/:id/ship", async (req, res) => {
  ok(res, await transitionOrderStatus(req.user!, req.params.id, "shipped"), "Order marked as shipped");
});

ordersRouter.patch("/:id/deliver", async (req, res) => {
  ok(res, await transitionOrderStatus(req.user!, req.params.id, "delivered"), "Order marked as delivered");
});

ordersRouter.post("/:id/refund-request", async (req, res) => {
  const { reason } = refundRequestSchema.parse(req.body);
  ok(res, await requestOrderRefund(req.user!, req.params.id, reason), "Refund requested", undefined, 201);
});

// ----- Seller: /api/v1/seller/orders -----
export const sellerOrdersRouter = Router();
sellerOrdersRouter.use(authenticate, requireApprovedSeller);

sellerOrdersRouter.get("/", async (req, res) => {
  const { items, meta } = await listSellerOrders(req.user!, orderListQuerySchema.parse(req.query));
  ok(res, items, "Seller orders", meta);
});

// ----- Admin: /api/v1/admin/refund-requests & /api/v1/admin/orders -----
export const adminRefundRouter = Router();
adminRefundRouter.use(authenticate, requireRole("admin"));

adminRefundRouter.get("/refund-requests", async (req, res) => {
  const { page, limit } = paginationSchema.parse(req.query);
  const { items, meta } = await adminListRefundRequests(page, limit);
  ok(res, items, "Refund requests", meta);
});

adminRefundRouter.patch("/orders/:id/refund", async (req, res) => {
  ok(res, await adminApproveRefund(req.params.id), "Order refunded");
});

adminRefundRouter.patch("/orders/:id/refund-reject", async (req, res) => {
  const { reason } = rejectRefundSchema.parse(req.body);
  ok(res, await adminRejectRefund(req.params.id, reason), "Refund request rejected");
});
