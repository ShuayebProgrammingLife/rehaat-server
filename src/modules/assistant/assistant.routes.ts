import { Router, type NextFunction, type Request, type Response } from "express";
import { ok } from "../../lib/response.js";
import { AppError } from "../../middleware/error.js";
import { assistantChatSchema } from "./assistant.schema.js";
import { chatWithAssistant, getAssistantModelClient } from "./assistant.service.js";

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 20;
const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimit(req: Request, _res: Response, next: NextFunction) {
  const ip = req.ip || "unknown";
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt <= now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return next();
  }
  if (entry.count >= MAX_REQUESTS) {
    throw new AppError(429, "Too many assistant requests. Please wait a minute and try again.");
  }
  entry.count += 1;
  next();
}

export const assistantRouter = Router();

assistantRouter.post("/chat", rateLimit, async (req, res) => {
  const input = assistantChatSchema.parse(req.body);
  const client = getAssistantModelClient();
  const result = await chatWithAssistant(input, client);
  ok(res, result, "Assistant reply");
});
