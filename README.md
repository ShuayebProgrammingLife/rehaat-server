# ReHaat Server

Express 5 + TypeScript ESM + MongoDB API for ReHaat (`Bechedaw.com`).

## Analytics

All dashboard statistics are computed exclusively on the server using MongoDB aggregation pipelines (`$match`, `$group`, `$project`, `$lookup`, `$unwind`, `$sort`, and `$dateToString`). Revenue counts only `paymentStatus: "paid"` and excludes `status: "refunded"`. Missing months in 12-month series are zero-filled on the server.

- `GET /api/v1/user/stats` — Buyer summary (`totalOrders`, `totalSpent`, `wishlistCount`, `recentOrders`, `recentReviews`, `monthlySpending` over 12 months).
- `GET /api/v1/seller/stats` — Approved seller summary (`listings` by status, `listingStatusDistribution`, `ordersReceived`, `totalRevenue`, `pendingShipments`, `recentOrders` with `$lookup` buyer name, 12-month `monthlyRevenue` & `monthlyOrders`).
- `GET /api/v1/admin/stats` — Platform summary (`totalUsers`, `sellers` by status, `listings` by status, `totalOrders`, `totalRevenue`, 12-month `monthlyListings`/`monthlyOrders`/`monthlyRevenue`, `topCategories` via `$lookup categories`, `sellerApplicationTrend`, `needsAttention` counts, and top-5 per-seller `leaderboard`).
- `GET /api/v1/stats/popular-categories` — Public top categories by approved listing count.
