import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { env } from "../config/env.js";
import { getDb } from "../lib/db.js";
import { AppError } from "./error.js";

export type Role = "admin" | "user" | "seller";
export type SellerStatus = "pending" | "approved" | "rejected";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  sellerStatus?: SellerStatus;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

// Public keys published by Better Auth. jose caches them and refreshes when a new key id appears.
const jwks = createRemoteJWKSet(new URL("/api/auth/jwks", env.AUTH_BASE_URL));

function userFilter(id: string) {
  return ObjectId.isValid(id) ? { $or: [{ _id: new ObjectId(id) }, { id }] } : { id };
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError(401, "Authentication required");
  }

  let subject: string | undefined;
  try {
    const { payload } = await jwtVerify(header.slice(7), jwks, { issuer: env.AUTH_BASE_URL });
    subject = payload.sub;
  } catch {
    throw new AppError(401, "Invalid or expired token");
  }
  if (!subject) throw new AppError(401, "Invalid token");

  // The token proves who the user is. Role and ban status always come from the database.
  const db = await getDb();
  const user = await db.collection("users").findOne(userFilter(subject));
  if (!user) throw new AppError(401, "Account not found");
  if (user.isBanned) throw new AppError(403, "This account has been banned");

  req.user = {
    id: String(user._id ?? user.id),
    name: user.name,
    email: user.email,
    role: (user.role ?? "user") as Role,
    sellerStatus: user.sellerStatus as SellerStatus | undefined,
  };
  next();
}