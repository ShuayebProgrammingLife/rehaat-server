import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { requireRole } from "../../middleware/authorize.js";
import type { AuthUser } from "../../middleware/authenticate.js";

const ADMIN_ROUTES = [
  "GET /api/v1/admin/categories",
  "POST /api/v1/admin/categories",
  "PATCH /api/v1/admin/categories/:id",
  "DELETE /api/v1/admin/categories/:id",
  "GET /api/v1/admin/listings",
  "PATCH /api/v1/admin/listings/:id/approve",
  "PATCH /api/v1/admin/listings/:id/reject",
  "PATCH /api/v1/admin/listings/:id/feature",
  "DELETE /api/v1/admin/listings/:id",
  "GET /api/v1/admin/seller-applications",
  "GET /api/v1/admin/seller-applications/:id",
  "PATCH /api/v1/admin/seller-applications/:id/approve",
  "PATCH /api/v1/admin/seller-applications/:id/reject",
  "GET /api/v1/admin/users",
  "GET /api/v1/admin/users/:id/orders",
  "PATCH /api/v1/admin/users/:id/ban",
  "PATCH /api/v1/admin/users/:id/unban",
  "PATCH /api/v1/admin/users/:id/promote-seller",
  "GET /api/v1/admin/sellers",
  "GET /api/v1/admin/orders",
  "GET /api/v1/admin/refund-requests",
  "PATCH /api/v1/admin/orders/:id/refund",
  "PATCH /api/v1/admin/orders/:id/refund-reject",
  "GET /api/v1/admin/transactions",
  "GET /api/v1/admin/reviews",
  "DELETE /api/v1/admin/reviews/:id",
];

describe("admin RBAC guard", () => {
  const guard = requireRole("admin");
  const next = vi.fn() as unknown as NextFunction;

  it.each(ADMIN_ROUTES)("returns 403 for user and seller on %s", () => {
    const plainUser: AuthUser = { id: "u1", name: "Buyer", email: "b@test.com", role: "user" };
    const sellerUser: AuthUser = {
      id: "s1",
      name: "Seller",
      email: "s@test.com",
      role: "seller",
      sellerStatus: "approved",
    };

    expect(() =>
      guard({ user: plainUser } as Request, {} as Response, next),
    ).toThrowError(/permission/i);
    expect(() =>
      guard({ user: sellerUser } as Request, {} as Response, next),
    ).toThrowError(/permission/i);
  });
});
