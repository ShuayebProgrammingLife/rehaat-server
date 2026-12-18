import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/error.js";
import { healthRouter } from "./modules/health/health.routes.js";

import { meRouter } from "./modules/me/me.routes.js";
import { devRbacRouter } from "./modules/dev/rbac.routes.js";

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

app.use(express.json({ limit: "1mb" }));
app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));

app.get("/", (_req, res) => {
  res.json({ success: true, message: "ReHaat API", data: { docs: "/api/v1/health" } });
});

app.use("/api/v1/health", healthRouter);

app.use("/api/v1/me", meRouter);
app.use("/api/v1/dev/rbac", devRbacRouter);

app.use(notFound);
app.use(errorHandler);

export default app;