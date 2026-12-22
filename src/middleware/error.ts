import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function notFound(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ success: false, message: err.message });
  }
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: err.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
  }
  if (typeof err === "object" && err !== null && (err as { code?: unknown }).code === 11000) {
    return res
      .status(409)
      .json({ success: false, message: "A record with the same unique value already exists" });
  }
  const httpError = err as { status?: number; type?: string } | null;
  if (typeof httpError?.status === "number" && httpError.status >= 400 && httpError.status < 500) {
    const message =
      httpError.type === "entity.too.large"
        ? "The request is too large"
        : httpError.type === "entity.parse.failed"
          ? "The request body is not valid JSON"
          : "The request could not be processed";
    return res.status(httpError.status).json({ success: false, message });
  }
  console.error(err);
  return res.status(500).json({ success: false, message: "Internal server error" });
}