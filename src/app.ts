import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/error.js";
import { healthRouter } from "./modules/health/health.routes.js";

import { meRouter } from "./modules/me/me.routes.js";

import { publicCategoryRouter, adminCategoryRouter } from "./modules/categories/categories.routes.js";
import { publicListingRouter, sellerListingRouter, adminListingRouter } from "./modules/listings/listings.routes.js";
import { notificationRouter } from "./modules/notifications/notifications.routes.js";
import {
  sellerApplicationRouter,
  adminSellerApplicationRouter,
} from "./modules/seller-applications/seller-applications.routes.js";
import { adminUsersRouter, adminSellersRouter } from "./modules/users/users.routes.js";

import { uploadsRouter } from "./modules/uploads/uploads.routes.js";
import {
  adminRefundRouter,
  ordersRouter,
  sellerOrdersRouter,
} from "./modules/orders/orders.routes.js";
import {
  paymentsRouter,
  sslcommerzCallbackRouter,
  stripeWebhookRouter,
} from "./modules/payments/payments.routes.js";
import {
  adminReviewsRouter,
  publicListingReviewsRouter,
  publicSellerReviewsRouter,
  reviewsRouter,
} from "./modules/reviews/reviews.routes.js";
import { wishlistRouter } from "./modules/wishlist/wishlist.routes.js";
import { adminOrdersRouter } from "./modules/admin/admin.routes.js";
import {
  adminStatsRouter,
  publicStatsRouter,
  sellerStatsRouter,
  userStatsRouter,
} from "./modules/stats/stats.routes.js";
import { assistantRouter } from "./modules/assistant/assistant.routes.js";
import { messagesRouter } from "./modules/messages/messages.routes.js";

const app = express();

app.set("trust proxy", 1);
app.use(helmet());

const allowedOrigins = env.CLIENT_URL.split(",").map((o) => o.trim().replace(/\/$/, ""));

app.use(
  cors({
    origin(origin, callback) {
      // No Origin header means a non-browser call (curl, health checks): allow it.
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);

// Must come before the app-wide JSON parser below, which only allows 1 MB.
app.use("/api/v1/uploads", uploadsRouter);
app.use("/api/v1/payments", stripeWebhookRouter);
app.use("/api/v1/payments", sslcommerzCallbackRouter);

app.use(express.json({ limit: "1mb" }));
app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));

app.get("/", (_req, res) => {
  res.json({ success: true, message: "ReHaat API", data: { docs: "/api/v1/health" } });
});

app.use("/api/v1/health", healthRouter);

app.use("/api/v1/me", meRouter);

app.use("/api/v1/categories", publicCategoryRouter);
app.use("/api/v1/listings", publicListingRouter);
app.use("/api/v1/listings", publicListingReviewsRouter);
app.use("/api/v1/sellers", publicSellerReviewsRouter);
app.use("/api/v1/seller/listings", sellerListingRouter);
app.use("/api/v1/seller/orders", sellerOrdersRouter);
app.use("/api/v1/admin/categories", adminCategoryRouter);
app.use("/api/v1/admin/listings", adminListingRouter);
app.use("/api/v1/seller-applications", sellerApplicationRouter);
app.use("/api/v1/admin/seller-applications", adminSellerApplicationRouter);
app.use("/api/v1/admin/users", adminUsersRouter);
app.use("/api/v1/admin/sellers", adminSellersRouter);
app.use("/api/v1/admin", adminRefundRouter);
app.use("/api/v1/admin", adminOrdersRouter);
app.use("/api/v1/admin/stats", adminStatsRouter);
app.use("/api/v1/seller/stats", sellerStatsRouter);
app.use("/api/v1/user/stats", userStatsRouter);
app.use("/api/v1/stats", publicStatsRouter);
app.use("/api/v1/assistant", assistantRouter);
app.use("/api/v1/messages", messagesRouter);
app.use("/api/v1/admin/reviews", adminReviewsRouter);
app.use("/api/v1/orders", ordersRouter);
app.use("/api/v1/payments", paymentsRouter);
app.use("/api/v1/reviews", reviewsRouter);
app.use("/api/v1/wishlist", wishlistRouter);
app.use("/api/v1/notifications", notificationRouter);

app.use(notFound);
app.use(errorHandler);

export default app;