import { ObjectId } from "mongodb";
import {
  categoriesCol,
  listingsCol,
  ordersCol,
  reviewsCol,
  sellerApplicationsCol,
  usersCol,
} from "../../lib/collections.js";

function last12Months(): string[] {
  const months: string[] = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return months;
}

function startOf12MonthsAgo(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
}

function fill12Months<T extends Record<string, number>>(
  rows: Array<{ _id: string } & Partial<T>>,
  defaults: T,
): Array<{ month: string } & T> {
  const byMonth = new Map(rows.map((r) => [r._id, r]));
  return last12Months().map((month) => {
    const found = byMonth.get(month);
    const merged = { ...defaults } as T;
    if (found) {
      for (const key of Object.keys(defaults) as Array<keyof T>) {
        if (typeof found[key] === "number") {
          merged[key] = found[key] as T[keyof T];
        }
      }
    }
    return { month, ...merged };
  });
}

export async function getPopularCategories(limit = 8) {
  const col = await listingsCol();
  return col
    .aggregate([
      { $match: { status: "approved", isDeleted: false } },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: limit },
      { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } },
      { $unwind: "$category" },
      {
        $project: {
          _id: 0,
          categoryId: "$category._id",
          name: "$category.name",
          slug: "$category.slug",
          count: 1,
        },
      },
    ])
    .toArray();
}

export async function getUserStats(userIdHex: string) {
  const userId = new ObjectId(userIdHex);
  const since = startOf12MonthsAgo();

  const [orders, users, reviews] = await Promise.all([ordersCol(), usersCol(), reviewsCol()]);

  const [summaryRows, monthlyRows, recentOrders, recentReviews, userDoc] = await Promise.all([
    orders
      .aggregate([
        { $match: { buyerId: userId } },
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalSpent: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$paymentStatus", "paid"] }, { $ne: ["$status", "refunded"] }] },
                  "$amount",
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray(),
    orders
      .aggregate([
        {
          $match: {
            buyerId: userId,
            paymentStatus: "paid",
            status: { $ne: "refunded" },
            createdAt: { $gte: since },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            amount: { $sum: "$amount" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { buyerId: userId } },
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: 5 },
        {
          $project: {
            amount: 1,
            status: 1,
            paymentStatus: 1,
            snapshot: 1,
            createdAt: 1,
          },
        },
      ])
      .toArray(),
    reviews
      .aggregate([
        { $match: { reviewerId: userId } },
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: 5 },
        { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", as: "listing" } },
        { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            orderId: 1,
            rating: 1,
            comment: 1,
            createdAt: 1,
            listingTitle: "$listing.title",
          },
        },
      ])
      .toArray(),
    users.findOne({ _id: userId }, { projection: { wishlist: 1 } }),
  ]);

  return {
    totalOrders: (summaryRows[0]?.totalOrders as number | undefined) ?? 0,
    totalSpent: (summaryRows[0]?.totalSpent as number | undefined) ?? 0,
    wishlistCount: Array.isArray(userDoc?.wishlist) ? userDoc.wishlist.length : 0,
    recentOrders,
    recentReviews,
    monthlySpending: fill12Months(
      monthlyRows as Array<{ _id: string; amount?: number; orders?: number }>,
      { amount: 0, orders: 0 },
    ),
  };
}

export async function getSellerStats(sellerIdHex: string) {
  const sellerId = new ObjectId(sellerIdHex);
  const since = startOf12MonthsAgo();
  const [listings, orders] = await Promise.all([listingsCol(), ordersCol()]);

  const [listingStatusRows, orderSummaryRows, monthlyOrderRows, recentOrders] = await Promise.all([
    listings
      .aggregate([
        { $match: { sellerId, isDeleted: false } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { sellerId } },
        {
          $group: {
            _id: null,
            ordersReceived: { $sum: 1 },
            pendingShipments: {
              $sum: { $cond: [{ $eq: ["$status", "confirmed"] }, 1, 0] },
            },
            totalRevenue: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$paymentStatus", "paid"] }, { $ne: ["$status", "refunded"] }] },
                  "$amount",
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { sellerId, createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            orders: { $sum: 1 },
            revenue: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$paymentStatus", "paid"] }, { $ne: ["$status", "refunded"] }] },
                  "$amount",
                  0,
                ],
              },
            },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { sellerId } },
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: 5 },
        { $lookup: { from: "users", localField: "buyerId", foreignField: "_id", as: "buyer" } },
        { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            amount: 1,
            status: 1,
            paymentStatus: 1,
            snapshot: 1,
            createdAt: 1,
            buyerName: "$buyer.name",
          },
        },
      ])
      .toArray(),
  ]);

  const byStatus = { approved: 0, pending: 0, sold: 0, rejected: 0 };
  for (const row of listingStatusRows) {
    const key = row._id as keyof typeof byStatus;
    if (key in byStatus) byStatus[key] = row.count as number;
  }
  const totalListings = byStatus.approved + byStatus.pending + byStatus.sold + byStatus.rejected;

  const monthly = fill12Months(
    monthlyOrderRows as Array<{ _id: string; orders?: number; revenue?: number }>,
    { orders: 0, revenue: 0 },
  );

  return {
    listings: { total: totalListings, ...byStatus },
    listingStatusDistribution: [
      { status: "approved", count: byStatus.approved },
      { status: "pending", count: byStatus.pending },
      { status: "sold", count: byStatus.sold },
      { status: "rejected", count: byStatus.rejected },
    ],
    ordersReceived: (orderSummaryRows[0]?.ordersReceived as number | undefined) ?? 0,
    totalRevenue: (orderSummaryRows[0]?.totalRevenue as number | undefined) ?? 0,
    pendingShipments: (orderSummaryRows[0]?.pendingShipments as number | undefined) ?? 0,
    recentOrders,
    monthlyRevenue: monthly.map(({ month, revenue }) => ({ month, revenue })),
    monthlyOrders: monthly.map(({ month, orders: count }) => ({ month, orders: count })),
  };
}

export async function getAdminStats() {
  const since = startOf12MonthsAgo();
  const [users, listings, orders, apps] = await Promise.all([
    usersCol(),
    listingsCol(),
    ordersCol(),
    sellerApplicationsCol(),
  ]);

  const [
    userCounts,
    sellerCounts,
    listingStatusRows,
    orderSummaryRows,
    refundRequestCount,
    monthlyListingsRows,
    monthlyOrdersRows,
    topCategories,
    appTrendRows,
    leaderboard,
  ] = await Promise.all([
    users.aggregate([{ $group: { _id: null, total: { $sum: 1 } } }]).toArray(),
    users
      .aggregate([
        { $match: { role: "seller" } },
        { $group: { _id: "$sellerStatus", count: { $sum: 1 } } },
      ])
      .toArray(),
    listings
      .aggregate([
        { $match: { isDeleted: false } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
    orders
      .aggregate([
        {
          $group: {
            _id: null,
            totalOrders: { $sum: 1 },
            totalRevenue: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$paymentStatus", "paid"] }, { $ne: ["$status", "refunded"] }] },
                  "$amount",
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray(),
    orders.countDocuments({ "refundRequest.status": "pending" }),
    listings
      .aggregate([
        { $match: { isDeleted: false, createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            orders: { $sum: 1 },
            revenue: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$paymentStatus", "paid"] }, { $ne: ["$status", "refunded"] }] },
                  "$amount",
                  0,
                ],
              },
            },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    getPopularCategories(6),
    apps
      .aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            submitted: { $sum: 1 },
            approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
            rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    users
      .aggregate([
        { $match: { role: "seller", sellerStatus: "approved" } },
        {
          $lookup: {
            from: "listings",
            let: { sid: "$_id" },
            pipeline: [
              { $match: { $expr: { $eq: ["$sellerId", "$$sid"] }, isDeleted: false } },
              { $count: "n" },
            ],
            as: "listingStats",
          },
        },
        {
          $lookup: {
            from: "orders",
            let: { sid: "$_id" },
            pipeline: [
              { $match: { $expr: { $eq: ["$sellerId", "$$sid"] } } },
              {
                $group: {
                  _id: null,
                  orders: { $sum: 1 },
                  revenue: {
                    $sum: {
                      $cond: [
                        { $and: [{ $eq: ["$paymentStatus", "paid"] }, { $ne: ["$status", "refunded"] }] },
                        "$amount",
                        0,
                      ],
                    },
                  },
                },
              },
            ],
            as: "orderStats",
          },
        },
        {
          $project: {
            name: 1,
            businessName: 1,
            listings: { $ifNull: [{ $first: "$listingStats.n" }, 0] },
            orders: { $ifNull: [{ $first: "$orderStats.orders" }, 0] },
            revenue: { $ifNull: [{ $first: "$orderStats.revenue" }, 0] },
          },
        },
        { $sort: { revenue: -1, orders: -1 } },
        { $limit: 5 },
      ])
      .toArray(),
  ]);

  const sellers = { pending: 0, approved: 0, rejected: 0 };
  for (const row of sellerCounts) {
    const key = row._id as keyof typeof sellers;
    if (key in sellers) sellers[key] = row.count as number;
  }

  const listingsByStatus = { approved: 0, pending: 0, sold: 0, rejected: 0 };
  for (const row of listingStatusRows) {
    const key = row._id as keyof typeof listingsByStatus;
    if (key in listingsByStatus) listingsByStatus[key] = row.count as number;
  }

  const monthlyOrdersFilled = fill12Months(
    monthlyOrdersRows as Array<{ _id: string; orders?: number; revenue?: number }>,
    { orders: 0, revenue: 0 },
  );

  return {
    totalUsers: (userCounts[0]?.total as number | undefined) ?? 0,
    sellers,
    listings: listingsByStatus,
    listingStatusDistribution: [
      { status: "approved", count: listingsByStatus.approved },
      { status: "pending", count: listingsByStatus.pending },
      { status: "sold", count: listingsByStatus.sold },
      { status: "rejected", count: listingsByStatus.rejected },
    ],
    totalOrders: (orderSummaryRows[0]?.totalOrders as number | undefined) ?? 0,
    totalRevenue: (orderSummaryRows[0]?.totalRevenue as number | undefined) ?? 0,
    monthlyListings: fill12Months(
      monthlyListingsRows as Array<{ _id: string; count?: number }>,
      { count: 0 },
    ),
    monthlyOrders: monthlyOrdersFilled.map(({ month, orders: count }) => ({ month, orders: count })),
    monthlyRevenue: monthlyOrdersFilled.map(({ month, revenue }) => ({ month, revenue })),
    topCategories,
    sellerApplicationTrend: fill12Months(
      appTrendRows as Array<{ _id: string; submitted?: number; approved?: number; rejected?: number }>,
      { submitted: 0, approved: 0, rejected: 0 },
    ),
    needsAttention: {
      pendingSellers: sellers.pending,
      pendingListings: listingsByStatus.pending,
      refundRequests: refundRequestCount,
    },
    leaderboard,
  };
}
