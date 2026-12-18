import type { NextFunction, Request, Response } from "express";
import { AppError } from "./error.js";
import type { Role } from "./authenticate.js";

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw new AppError(401, "Authentication required");
    if (!roles.includes(req.user.role)) {
      throw new AppError(403, "You do not have permission to access this resource");
    }
    next();
  };
}

// Seller-only APIs: a seller whose application is still pending (or rejected) is blocked.
export function requireApprovedSeller(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) throw new AppError(401, "Authentication required");
  if (req.user.role !== "seller") {
    throw new AppError(403, "Only sellers can access this resource");
  }
  if (req.user.sellerStatus !== "approved") {
    throw new AppError(403, "Your seller account is not approved yet");
  }
  next();
}