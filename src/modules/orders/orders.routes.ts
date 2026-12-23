import { Router } from "express";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import { getStripeGateway } from "../payments/gateway.js";
import { createOrderSchema, orderListQuerySchema } from "./orders.schema.js";
import {
  createOrderWithCheckout,
  getMyOrder,
  listMyOrders,
  retryOrderPayment,
} from "./orders.service.js";

export const ordersRouter = Router();
ordersRouter.use(authenticate);

ordersRouter.post("/", async (req, res) => {
  const input = createOrderSchema.parse(req.body);
  const gateway = getStripeGateway();
  const result = await createOrderWithCheckout(req.user!, input, gateway);
  ok(res, result, "Order created", undefined, 201);
});

ordersRouter.get("/me", async (req, res) => {
  const { items, meta } = await listMyOrders(req.user!, orderListQuerySchema.parse(req.query));
  ok(res, items, "Your orders", meta);
});

ordersRouter.get("/:id", async (req, res) => {
  ok(res, await getMyOrder(req.user!, req.params.id), "Order");
});

ordersRouter.post("/:id/pay", async (req, res) => {
  const gateway = getStripeGateway();
  const result = await retryOrderPayment(req.user!, req.params.id, gateway);
  ok(res, result, "Checkout created");
});
