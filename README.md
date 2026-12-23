# ReHaat (Server) — Bechedaw.com

Express 5 + TypeScript ESM + MongoDB API for **ReHaat** (assignment project **Bechedaw.com**).

- **Live Client**: https://rehaat-web.vercel.app
- **Live Server**: https://rehaat-server.vercel.app

## Architecture

```mermaid
flowchart LR
  Browser["Next.js 16 Client"] -->|Bearer JWT| Express["Express 5 API (/api/v1)"]
  Express -->|JWKS Verify| BetterAuth["Client /api/auth/jwks"]
  Express -->|Queries & Aggregations| MongoDB[(MongoDB Atlas)]
  Express -->|Checkout & Webhooks| Stripe["Stripe Test Mode"]
  Express -->|Multipart Upload| ImgBB["ImgBB API"]
  Express -->|Structured JSON| Gemini["Google Gemini API"]
```

## API Overview

| Prefix | Auth | Purpose |
|---|---|---|
| `/api/v1/health` | Public | API & MongoDB health check |
| `/api/v1/categories` | Public / Admin | Browse categories; Admin CRUD |
| `/api/v1/listings` | Public / Seller / Admin | Search/filter/paginate; Seller CRUD; Admin moderation |
| `/api/v1/seller-applications` | User / Admin | Apply to sell; Admin approve/reject |
| `/api/v1/orders` | Buyer / Seller / Admin | Atomic reservation, lifecycle transitions, refunds |
| `/api/v1/payments` | Buyer / Seller / Webhook | Stripe webhook, confirm, payment history |
| `/api/v1/reviews` | Public / Buyer / Admin | Delivered-order reviews, seller ratings |
| `/api/v1/wishlist` | Authenticated | Save/remove approved listings |
| `/api/v1/notifications` | Authenticated | In-app notifications & read state |
| `/api/v1/uploads/images` | Authenticated | Magic-byte validated ImgBB uploads |
| `/api/v1/assistant/chat` | Public (rate-limited) | Gemini-powered ReHaat Assistant |
| `/api/v1/*/stats` | Public / Role-guarded | MongoDB aggregation analytics |

## Analytics

All dashboard statistics are computed exclusively on the server using MongoDB aggregation pipelines (`$match`, `$group`, `$project`, `$lookup`, `$unwind`, `$sort`, and `$dateToString`). Revenue counts only `paymentStatus: "paid"` and excludes `status: "refunded"`. Missing months in 12-month series are zero-filled on the server.

- `GET /api/v1/user/stats` — Buyer summary (`totalOrders`, `totalSpent`, `wishlistCount`, `recentOrders`, `recentReviews`, `monthlySpending`).
- `GET /api/v1/seller/stats` — Approved seller summary (`listings` by status, `listingStatusDistribution`, `ordersReceived`, `totalRevenue`, `pendingShipments`, `recentOrders`, 12-month `monthlyRevenue` & `monthlyOrders`).
- `GET /api/v1/admin/stats` — Platform summary (`totalUsers`, `sellers`, `listings`, `totalOrders`, `totalRevenue`, 12-month trends, `topCategories`, `sellerApplicationTrend`, `needsAttention`, `leaderboard`).
- `GET /api/v1/stats/popular-categories` — Public top categories by approved listing count.

## Tech Stack & Packages

- **Runtime & Framework**: `express` (5.3.0), `cors`, `helmet`, `morgan`, `dotenv`, `typescript`
- **Database & Auth**: `mongodb`, `jose`, `zod`
- **Integrations**: `stripe`, `@google/genai`
- **Dev & Test**: `tsx`, `vitest`

## Local Setup

1. Copy `.env.example` to `.env` and fill in:
   - `NODE_ENV`, `PORT`, `MONGODB_URI`, `MONGODB_DB`, `CLIENT_URL`, `AUTH_BASE_URL`
   - `IMGBB_API_KEY`, `DEMO_SELLER_EMAIL`
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYMENT_CURRENCY`, `BDT_PER_USD`
   - `GEMINI_API_KEY`, `GEMINI_MODEL`
2. Run database setup scripts:
   ```bash
   npm install
   npm run db:indexes
   npm run db:seed
   npm run db:seed:demo
   npm run dev
   ```

## Test Credentials

| Role | Email | Password |
|---|---|---|
| Admin | *(owner to fill)* | *(owner to fill)* |
| Buyer (`user`) | *(owner to fill)* | *(owner to fill)* |
| Seller (`seller`) | *(owner to fill)* | *(owner to fill)* |

## Deployment Notes & Known Limitations

- Deploy on Vercel (`vercel.json` rewrites to `/api`). Set `CLIENT_URL` and `AUTH_BASE_URL` without trailing slashes.
- **Known Limitations**: ImgBB uploaded images are public URLs; contact form and newsletter on the client are UI-only.
