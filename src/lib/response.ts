import type { Response } from "express";

export function ok(
  res: Response,
  data: unknown,
  message = "OK",
  meta?: Record<string, unknown>,
  status = 200,
): void {
  res.status(status).json({ success: true, message, data, ...(meta ? { meta } : {}) });
}