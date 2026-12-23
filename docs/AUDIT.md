# ReHaat Audit & Stabilisation Report

Date: 2026-12-23  
Scope: `rehaat-client` and `rehaat-server` compared against `rehaat-client/AGENTS.md` and Assignment 10 (`Bechedaw.com`) requirements.

## 1. Snapshot & Verification

| Check | `rehaat-client` | `rehaat-server` |
|---|---|---|
| Commits (`git rev-list --count HEAD`) | `62` (req: ≥ 20) | `33` (req: ≥ 12) |
| TypeScript (`tsc --noEmit` / `next build`) | Pass | Pass |
| ESLint (`npm run lint`) | Pass | N/A (no lint script) |
| Production build (`npm run build`) | Pass (35 routes) | N/A (`tsc` build available) |
| Tracked env files (`git ls-files \| grep -i env`) | `.env.example` only | `.env.example`, `src/config/env.ts` only |
| Leaked secrets scan (`git grep`) | None found | None found |
| `.env.example` completeness | All 6 env names used in code, values cleared | All 8 env names used in code, values cleared |
| Pre-existing uncommitted files | `AGENTS.md`, `src/components/brand/logo.tsx` (left untouched) | None |

## 2. What Exists

### Required Checklist Items
- [x] **Better Auth config**: `rehaat-client/src/lib/auth.ts` with `mongodbAdapter`, `emailAndPassword` (`minPasswordLength: 6` + uppercase/lowercase hook), `nextCookies()`.
- [x] **`users` model with role fields**: `role`, `sellerStatus`, `isBanned`, `signupIntent`, `phone`, `address`, `businessName`, `businessDescription` (plus built-in `image`). Role/sellerStatus/isBanned have `input: false`.
- [x] **JWT plugin**: `jwt()` in `src/lib/auth.ts` (15m expiration) and `jwtClient()` in `src/lib/auth-client.ts`.
- [x] **Server JWT middleware**: `rehaat-server/src/middleware/authenticate.ts` verifies JWT via remote JWKS (`jose`) and reloads `role`, `sellerStatus`, and `isBanned` from MongoDB; `authorize.ts` provides `requireRole` and `requireApprovedSeller`.
- [x] **Backend modules**:
  - `src/modules/health` (`/api/v1/health`)
  - `src/modules/me` (`/api/v1/me`)
  - `src/modules/categories` (public + admin CRUD with delete guard when listings exist)
  - `src/modules/listings` (public search/filter/sort/pagination + featured + filters + details; approved seller CRUD/soft-delete; admin moderation/feature/remove)
  - `src/modules/notifications` (list, unread count, mark read, mark all read)
  - `src/modules/uploads` (authenticated ImgBB upload with magic-byte validation, mounted before app-wide `express.json()`)
- [x] **Client upload helper & reusable UI**: `src/lib/image-upload.ts` (browser resize, JWT Bearer token) and `src/components/shared/image-uploader.tsx` (single/multiple, previews, remove, retry).
- [x] **Dashboard foundation (all 3 roles)**:
  - `src/lib/api-client.ts` (JWT-cached `apiFetch`, `useApiQuery`, `useApiMutation`), `QueryProvider`, `src/lib/dashboard-nav.ts`.
  - Shared components: `PageHeader`, `StatCard`, `DataTable`, `StatusBadge`, `ConfirmDialog`, `ChartCard`, `NotificationBell`, `DashboardShell`.
  - Server-side role layouts for `/dashboard/user`, `/dashboard/seller` (with pending/rejected status gate), and `/dashboard/admin`.
  - All 22 dashboard routes exist as pages with skeletons, empty, and error states.
  - Login/register redirect by role when no `?next` is set; temporary `/me` page removed.
- [x] **Route group `(public)`**: `src/app/(public)/` with navbar and footer.
- [x] **Root `not-found`**: `src/app/not-found.tsx` (no `loading.tsx` shadowing `notFound()` calls).

### Partial Items
- [~] **`AvatarPicker` in register form**: `AvatarPicker` is wired into `src/components/auth/register-form.tsx`, **but `register-form.tsx` is not imported by `src/app/(public)/register/page.tsx`**. The active `/register` route still renders the older unstyled form without `AvatarPicker`.
- [~] **In-app notifications**: Server module and dashboard `NotificationBell` UI both exist.
- [~] **Featured listings**: Admin `isFeatured` flag/endpoint exists; no seller promotion flow.

## 3. What Is Missing vs Marks Checklist

Ordered by priority:

1. **P0 — Auth UI & Route Group `(auth)`**
   - Missing `src/app/(auth)` route group (currently `/login` and `/register` live inside `(public)`).
   - Active `/register` does not mount `RegisterForm` / `AvatarPicker`.
   - `RegisterForm` password validation (`length >= 8`, no upper/lowercase check) conflicts with `auth.ts` (`length >= 6`, requires uppercase + lowercase).
2. **P0 — Seller Application Flow (`sellerApplications`)**
   - Missing `sellerApplications` collection, indexes, API module, and NID/document upload UI.
   - New sellers registering with `signupIntent: "sell"` do not yet create an auditable `sellerApplications` record.
3. **P0 — Orders & Payments (`orders`, `payments`)**
   - Missing `orders` and `payments` collections, indexes, and API modules.
   - Missing listing reservation, server-side DB price enforcement, Stripe/SSLCommerz integration, webhook/callback verification (mounted before `express.json()`), duplicate-payment prevention, and refund workflow.
   - Missing `/checkout/[listingId]` (currently linked from `BuyPanel`, returns 404).
4. **P0 — Dashboard Business Logic (All 3 Roles)**
   - All 22 routes exist structurally, but still render placeholders instead of live API data/forms/tables/charts.
5. **P0 — Reviews & Ratings (`reviews`)**
   - Missing `reviews` collection (unique `orderId`), API module (delivered-order check), seller rating aggregation.
   - Listing Details Reviews section, `SellerCard` rating/verified label, and Home `Testimonials` are still static/hardcoded.
6. **P0 — AI Shopping Assistant (Mandatory Challenge 1)**
   - Missing Gemini API backend module (`GEMINI_API_KEY` env var, server-only, safe public listing fields) and chat UI.
7. **P0 — Analytics Aggregation Pipelines (Challenge 4)**
   - Missing user, seller, and admin MongoDB aggregation endpoints (`$match`, `$group`, `$project`, `$lookup`, `$sort`) wired to Recharts.
8. **P1 — Submission Docs & Cleanup**
   - `rehaat-client/README.md` is still `create-next-app` boilerplate; `rehaat-server/README.md` is empty.
   - Remove or restrict temporary `/status` route before final submission if not needed.
9. **P2 — Optional Distinction Features**
   - PDF invoice/receipt generation, wishlist price-drop alerts, email notifications.

## 4. Risks (Ordered by Priority)

1. **High — `/checkout/[listingId]` returns 404**
   - `BuyPanel` links to `/checkout/[listingId]`, which does not exist yet.
2. **High — Trailing-slash sensitivity in production env vars**
   - `BETTER_AUTH_URL` in `rehaat-client/src/lib/auth.ts` (`trustedOrigins`) and `AUTH_BASE_URL` in `rehaat-server/src/middleware/authenticate.ts` (`issuer`) are not stripped of trailing slashes.
   - Vercel preview deployments will fail CORS (`CLIENT_URL`) and Better Auth `trustedOrigins` unless explicitly listed.
3. **High — Vercel serverless upload body limit**
   - `uploads.routes.ts` allows `express.json({ limit: "5mb" })` while Vercel's platform limit is ~4.5 MB.
4. **Medium — Password validation mismatch in unused `RegisterForm`**
   - `src/components/auth/register-form.tsx` checks `>= 8` chars with no uppercase/lowercase check, while `src/lib/auth.ts` requires `>= 6` chars + uppercase + lowercase.
5. **Medium — Hardcoded localhost fallback**
   - `rehaat-client/src/lib/api.ts` falls back to `http://localhost:5001` if `NEXT_PUBLIC_API_URL` is unset.
   - `rehaat-server/src/config/env.ts` defaults `PORT` to `5001`; `src/server.ts` logs `http://localhost:${env.PORT}` (local dev only).
6. **Medium — `sellerStatus` and review stats omitted on public listing details**
   - `getPublicListing` in `listings.service.ts` does not project `sellerStatus`, while `SellerCard` always displays "Verified seller" and "No reviews yet".
7. **Low — `DEMO_SELLER_EMAIL` fallback & stray `picsum.photos` map**
   - `src/scripts/seed-demo.ts` falls back to `seller@test.com`; `rehaat-client/src/lib/listing-images.ts` maps seeded URLs to local `/images/*` files.
8. **Low — Unused `listing_text` index & external `bun.lock` warning**
   - `create-indexes.ts` creates a MongoDB text index not used by `$regex` search.
   - `next build` logs a benign warning about `/Users/a1-6/bun.lock` outside the client git repo.
