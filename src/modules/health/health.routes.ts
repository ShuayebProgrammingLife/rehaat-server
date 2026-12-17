import { Router } from "express";
import { getDb } from "../../lib/db.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    res.json({
      success: true,
      message: "ReHaat API is healthy",
      data: { service: "rehaat-server", database: "connected", time: new Date().toISOString() },
    });
  } catch (err) {
    console.error("Health check failed:", err);
    res.status(503).json({
      success: false,
      message: "Database unavailable",
      data: { service: "rehaat-server", database: "disconnected" },
    });
  }
});