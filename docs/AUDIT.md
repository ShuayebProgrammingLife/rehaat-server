# ReHaat Audit & Stabilisation Report

Date: 2026-12-22  
Scope: `rehaat-client` and `rehaat-server` compared against `rehaat-client/AGENTS.md` and Assignment 10 (`Bechedaw.com`) requirements.

## 1. Snapshot & Verification

| Check | `rehaat-client` | `rehaat-server` |
|---|---|---|
| Commits (`git rev-list --count HEAD`) | `53` (req: ≥ 20) | `29` (req: ≥ 12) |
| TypeScript (`npm run typecheck`) | Checked via `next build` (pass) | Pass |
| ESLint (`npm run lint`) | Pass | N/A (no lint script) |
| Production build (`npm run build`) | Pass (after clearing stale `.next` cache) | N/A (`tsc` build available) |
| Tracked env files (`git ls-files \| grep -i env`) | `.env.example` only | `.env.example`, `src/config/env.ts` only |
| Leaked secrets scan (`git grep`) | None found | None found |
| `.env.example` completeness | All 6 env names used in code, values cleared | All 8 env names used in code (`DEMO_SELLER_EMAIL` added), values cleared |
| Pre-existing uncommitted files | `src/app/(public)/me/page.tsx`, `src/components/brand/logo.tsx` (left untouched) | None |

Note: `rehaat-client` is 5 commits ahead of `origin/main` (unpushed).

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
- [x] **Client upload helper**: `rehaat-client/src/lib/image-upload.ts` (resizes in browser, sends JWT Bearer token).
- [x] **Route group `(public)`**: `src/app/(public)/` with navbar and footer.
- [x] **Root `not-found`**: `src/app/not-found.tsx` (no `loading.tsx` shadowing `notFound()` calls).
- [x] **Public pages**: Home, Browse Listings, Listing Details, Categories, Category Detail, About, Contact (UI-only validated), Terms, Privacy, Image Credits, Unauthorized (403), temporary `/me` and `/status`.
- [x] **Conventions**: `next/image` uses `preload` (not `priority`); Express 5 ESM uses `.js` relative imports; `ok()` / `AppError` / Zod validation used consistently.

### Partial Items
- [~] **`AvatarPicker` in register form**: `AvatarPicker` exists and is wired into `src/components/auth/register-form.tsx`, **but `register-form.tsx` is not imported by `src/app/(public)/register/page.tsx`**. The active `/register` route still renders an older unstyled form without `AvatarPicker`.
- [~] **In-app notifications**: Server module exists; no UI bell/panel on the client yet.
- [~] **Featured listings**: Admin `isFeatured` flag/endpoint exists; no seller promotion flow.

## 3. What Is Missing vs Marks Checklist

Ordered by priority:

1. **P0 — Auth UI & Route Group `(auth)`**
   - Missing `src/app/(auth)` route group (currently `/login` and `/register` live inside `(public)`).
   - Active `/register` does not mount `RegisterForm` / `AvatarPicker`.
   - Active `/login` uses old unstyled form and redirects to `/me` instead of `?next=` or role dashboard.
   - `RegisterForm` password validation (`length >= 8`, no upper/lowercase check) conflicts with `auth.ts` (`length >= 6`, requires uppercase + lowercase).
2. **P0 — Seller Application Flow (`sellerApplications`)**
   - Missing `sellerApplications` collection, indexes, API module, and NID/document upload flow.
   - New sellers registering with `signupIntent: "sell"` do not yet create an auditable `sellerApplications` record.
   - Missing `/dashboard/user/become-seller` and admin approval UI.
3. **P0 — Orders & Payments (`orders`, `payments`)**
   - Missing `orders` and `payments` collections, indexes, and API modules.
   - Missing listing reservation logic, server-side DB price enforcement, Stripe/SSLCommerz gateway integration, webhook/callback verification (mounted before `express.json()`), duplicate-payment prevention, and refund workflow.
   - Missing `/checkout/[listingId]` (currently linked from `BuyPanel`, returns 404).
4. **P0 — Role-Based Dashboards (All 3)**
   - **User (`/dashboard/user`)**: Overview, My Orders, Order Details, My Reviews, Become a Seller, Profile Management, Wishlist (all navbar/CTA links currently 404).
   - **Seller (`/dashboard/seller`)**: Pending/rejected seller status page, Overview, My Listings, Create Listing, Edit Listing, My Sales, My Purchases, Profile Management.
   - **Admin (`/dashboard/admin`)**: Overview, Manage Users, Manage Sellers, Manage Listings, Manage Categories, Manage Orders (refunds), Manage Transactions, Manage Reviews.
   - Missing private-route session guards that avoid login redirects while session is loading on refresh.
5. **P0 — Reviews & Ratings (`reviews`)**
   - Missing `reviews` collection (unique `orderId`), API module (delivered-order check), seller rating aggregation.
   - Listing Details Reviews section, `SellerCard` rating/verified label, and Home `Testimonials` are currently static/hardcoded.
6. **P0 — AI Shopping Assistant (Mandatory Challenge 1)**
   - Missing Gemini API backend module (`GEMINI_API_KEY` env var, server-only, safe public listing fields) and chat UI.
7. **P0 — Analytics Aggregation Pipelines (Challenge 4)**
   - Missing user, seller, and admin MongoDB aggregation endpoints (`$match`, `$group`, `$project`, `$lookup`, `$sort`) and dashboard chart library.
8. **P1 — Submission Docs & Cleanup**
   - `rehaat-client/README.md` is still `create-next-app` boilerplate; `rehaat-server/README.md` is empty.
   - Both need project overview, live URLs, features, packages, env names, and test credentials for all 3 roles.
   - Remove or restrict temporary dev routes (`/me`, `/status`) before final submission.
9. **P2 — Optional Distinction Features**
   - PDF invoice/receipt generation, wishlist price-drop alerts, email notifications, notification bell UI.

## 4. Risks (Ordered by Priority)

1. **High — Broken navigation / 404 on refresh for linked routes**
   - Navbar (`src/lib/nav.ts`), `SellCta`, `BuyPanel`, and `UnauthorizedActions` link to `/dashboard/*` and `/checkout/[listingId]`, none of which exist yet. Any click or refresh returns 404.
2. **High — Unverified production payment & auth flows**
   - `BETTER_AUTH_URL` in `src/lib/auth.ts` sets `trustedOrigins` without stripping trailing slashes; a trailing slash in Vercel env settings breaks Origin matching.
   - `AUTH_BASE_URL` in `rehaat-server/src/config/env.ts` is not normalized; a trailing slash causes `jwtVerify(..., { issuer: env.AUTH_BASE_URL })` in `authenticate.ts` to reject every valid token.
   - Vercel preview deployments will fail CORS (`CLIENT_URL`) and Better Auth `trustedOrigins` unless explicitly listed.
3. **High — Vercel serverless upload body limit**
   - `uploads.routes.ts` allows `express.json({ limit: "5mb" })` and `uploadSchema` allows 5,000,000 chars, which exceeds Vercel's ~4.5 MB request body limit. A 3 MB binary image becomes ~4 MB base64 plus JSON overhead; borderline uploads can hit a platform 413 before reaching Express.
4. **Medium — Password validation mismatch in unused `RegisterForm`**
   - `src/components/auth/register-form.tsx` checks `>= 8` chars with no uppercase/lowercase check, while `src/lib/auth.ts` requires `>= 6` chars with at least one uppercase and one lowercase letter.
5. **Medium — Hardcoded localhost defaults**
   - `rehaat-client/src/lib/api.ts`: falls back to `http://localhost:5001` if `NEXT_PUBLIC_API_URL` is unset (silent production failure if Vercel env var is missing).
   - `rehaat-server/src/config/env.ts`: `PORT` defaults to `5001` (fine locally, ignored on serverless).
   - `rehaat-server/src/server.ts`: logs `http://localhost:${env.PORT}` (local dev entrypoint only).
6. **Medium — `sellerStatus` and review stats omitted on public listing details**
   - `getPublicListing` in `listings.service.ts` does not project `sellerStatus`, while `SellerCard` always displays "Verified seller" and "No reviews yet".
7. **Low — `DEMO_SELLER_EMAIL` fallback & stray `picsum.photos` map**
   - `src/scripts/seed-demo.ts` falls back to `seller@test.com`; `rehaat-client/src/lib/listing-images.ts` maps seeded URLs to local `/images/*` files (clean up once real uploads replace demo data).
8. **Low — Unused `listing_text` index & external `bun.lock` warning**
   - `create-indexes.ts` creates a MongoDB text index that `listings.service.ts` does not use (search uses multi-word `$regex` for partial matches).
   - `next build` logs a benign warning about `/Users/a1-6/bun.lock` outside the client git repo.
9. **Low — Uncommitted / unpushed local client work**
   - `rehaat-client` has 5 unpushed commits and uncommitted edits in `me/page.tsx` and `logo.tsx`.

## 5. Fixes Applied in This Stabilisation Pass

- `rehaat-server` (`src/app.ts`): removed duplicate `app.use(express.json({ limit: "1mb" }))`.
- `rehaat-server` (`package.json`): removed duplicate top-level `db:indexes` and `db:seed` keys outside `scripts`.
- `rehaat-server` (`.env.example`): added missing `DEMO_SELLER_EMAIL=` and cleared example values.
- `rehaat-client` (`.env.example`): cleared example values so only variable names remain.
- `rehaat-server` (`docs/AUDIT.md`): added this audit report.
