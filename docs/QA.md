# ReHaat QA & Marks Checklist

Date: 2026-12-23

## 1. Local Automated Verification

| Check | Result | Notes |
|---|---|---|
| `rehaat-server` `npm run typecheck` | **PASS** | Zero TypeScript errors |
| `rehaat-server` `npm test` | **PASS** | 38/38 Vitest tests pass (`orders.test.ts`, `admin-rbac.test.ts`, `assistant.test.ts`) |
| `rehaat-client` `npm run lint` | **PASS** | Zero ESLint errors |
| `rehaat-client` `npm run build` | **PASS** | All 38 App Router routes compiled |
| Tracked `.env` check | **PASS** | Only `.env.example` tracked in both repos |
| Commit counts | **PASS** | Client ≥ 20, Server ≥ 12, conventional messages |

## 2. Marks Checklist Audit

- **Better Auth + MongoDB + JWT**: PASS (`src/lib/auth.ts`, `jwt()` + `jwtClient()`, banned user session hook).
- **Express JWKS + RBAC**: PASS (`authenticate.ts`, `requireRole`, `requireApprovedSeller`, 26 admin 403 tests).
- **8 Collections & Indexes**: PASS (`users`, `categories`, `listings`, `orders`, `payments`, `reviews`, `sellerApplications`, `notifications` in `create-indexes.ts`).
- **Search, Filter, Sort, Pagination (Challenge 2)**: PASS (MongoDB query operators on backend).
- **Image Upload (ImgBB)**: PASS (magic-byte validation, server-only key, `ImageUploader` & `AvatarPicker`).
- **Become a Seller & Admin Approval**: PASS (partial unique pending index, document upload, approve/reject/suspend).
- **Buy Now, Checkout & Stripe (Variant A)**: PASS (atomic 30m reservation, DB price only, webhook + `/payments/confirm`, idempotent `markOrderPaid`).
- **Order Lifecycle, Refunds, Reviews, Wishlist**: PASS (`ALLOWED_TRANSITIONS`, 1 review per delivered order, wishlist `$addToSet`/`$pull`).
- **Analytics Pipelines (Challenge 4)**: PASS (`$match`, `$group`, `$project`, `$lookup`, `$sort`, `$dateToString` + Recharts).
- **ReHaat Assistant (Challenge 1)**: PASS (`@google/genai`, safe retrieval, structured JSON, rate limit, `503` fallback).

## 3. Production Walkthrough (Live URLs)

Run these steps on `https://rehaat-web.vercel.app` after pushing `main` to GitHub:

1. Register a new buyer (`I want to Buy`) and a new seller (`I want to Sell`).
2. Log in as Admin → `/dashboard/admin/sellers` → approve the seller.
3. Log in as Seller → `/dashboard/seller/listings/create` → create a listing with photos.
4. Log in as Admin → `/dashboard/admin/listings` → approve the listing.
5. As Buyer → `/listings` → filter/sort to page 2 and open the listing.
6. Click **Buy Now** → complete Stripe test card payment → confirm redirect to `/checkout/success` and order status `confirmed`.
7. As Seller → `/dashboard/seller/sales` → click **Mark as Shipped**.
8. As Buyer → `/dashboard/user/orders/[id]` → click **Mark as Delivered** → click **Leave a Review**.
9. As Admin → `/dashboard/admin/transactions` & `/dashboard/admin` → verify transaction and net revenue.
10. Refresh every private `/dashboard/*` route (stays logged in), visit `/nonexistent-route` (custom 404), visit another role's dashboard (`/unauthorized`), and confirm zero CORS/404/504 errors in DevTools Console.
