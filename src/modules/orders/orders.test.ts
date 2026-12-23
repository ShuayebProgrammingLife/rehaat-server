import { ObjectId } from "mongodb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../middleware/authenticate.js";
import type { ListingDoc, OrderDoc, PaymentDoc } from "../../types/models.js";
import type { PaymentGateway } from "../payments/gateway.js";

const state = {
  listings: [] as ListingDoc[],
  orders: [] as OrderDoc[],
  payments: [] as PaymentDoc[],
  categories: [] as Array<{ _id: ObjectId; name: string }>,
};

vi.mock("../notifications/notifications.service.js", () => ({
  notify: vi.fn(async () => {}),
}));

vi.mock("../../lib/collections.js", () => ({
  listingsCol: async () => ({
    findOneAndUpdate: async (filter: Record<string, unknown>, update: { $set: Partial<ListingDoc> }) => {
      const now = new Date();
      const doc = state.listings.find(
        (l) =>
          l._id.equals(filter._id as ObjectId) &&
          l.status === filter.status &&
          l.isDeleted === filter.isDeleted &&
          (!l.reservedUntil || l.reservedUntil <= now),
      );
      if (!doc) return null;
      Object.assign(doc, update.$set);
      return doc;
    },
    updateOne: async (filter: Record<string, unknown>, update: { $set?: Partial<ListingDoc>; $unset?: Record<string, string> }) => {
      const doc = state.listings.find((l) => l._id.equals(filter._id as ObjectId));
      if (doc) {
        if (update.$set) Object.assign(doc, update.$set);
        if (update.$unset) {
          for (const key of Object.keys(update.$unset)) {
            delete (doc as unknown as Record<string, unknown>)[key];
          }
        }
      }
      return { matchedCount: doc ? 1 : 0 };
    },
  }),
  categoriesCol: async () => ({
    findOne: async (filter: { _id: ObjectId }) =>
      state.categories.find((c) => c._id.equals(filter._id)) ?? null,
  }),
  ordersCol: async () => ({
    insertOne: async (doc: OrderDoc) => {
      const _id = doc._id ?? new ObjectId();
      state.orders.push({ ...doc, _id });
      return { insertedId: _id };
    },
    findOne: async (filter: Record<string, unknown>) =>
      state.orders.find((o) => {
        if (filter._id && !o._id.equals(filter._id as ObjectId)) return false;
        if (filter.buyerId && !o.buyerId.equals(filter.buyerId as ObjectId)) return false;
        if (Array.isArray(filter.$or)) {
          const matchesOr = filter.$or.some((clause: Record<string, unknown>) => {
            if (clause.buyerId && o.buyerId.equals(clause.buyerId as ObjectId)) return true;
            if (clause.sellerId && o.sellerId.equals(clause.sellerId as ObjectId)) return true;
            return false;
          });
          if (!matchesOr) return false;
        }
        return true;
      }) ?? null,
    updateOne: async (filter: Record<string, unknown>, update: { $set?: Partial<OrderDoc>; $push?: { timeline: { status: OrderDoc["status"]; at: Date } } }) => {
      const doc = state.orders.find((o) => o._id.equals(filter._id as ObjectId));
      if (doc) {
        if (update.$set) Object.assign(doc, update.$set);
        if (update.$push?.timeline) doc.timeline.push(update.$push.timeline);
      }
      return { matchedCount: doc ? 1 : 0 };
    },
    findOneAndUpdate: async (filter: Record<string, unknown>, update: { $set?: Partial<OrderDoc>; $push?: { timeline: { status: OrderDoc["status"]; at: Date } } }) => {
      const doc = state.orders.find(
        (o) =>
          o._id.equals(filter._id as ObjectId) &&
          (!(filter.paymentStatus as { $ne?: string })?.$ne ||
            o.paymentStatus !== (filter.paymentStatus as { $ne: string }).$ne),
      );
      if (!doc) return null;
      if (update.$set) Object.assign(doc, update.$set);
      if (update.$push?.timeline) doc.timeline.push(update.$push.timeline);
      return doc;
    },
  }),
  paymentsCol: async () => ({
    findOne: async (filter: Record<string, unknown>) =>
      state.payments.find((p) => {
        if (filter.transactionId && p.transactionId !== filter.transactionId) return false;
        if (filter.orderId && !p.orderId.equals(filter.orderId as ObjectId)) return false;
        if (filter.status && p.status !== filter.status) return false;
        return true;
      }) ?? null,
    insertOne: async (doc: PaymentDoc) => {
      if (state.payments.some((p) => p.transactionId === doc.transactionId)) {
        const err = new Error("duplicate") as Error & { code: number };
        err.code = 11000;
        throw err;
      }
      const _id = doc._id ?? new ObjectId();
      state.payments.push({ ...doc, _id });
      return { insertedId: _id };
    },
  }),
}));

const { createOrderWithCheckout, getMyOrder, markOrderPaid, retryOrderPayment, transitionOrderStatus } = await import(
  "./orders.service.js"
);

const fakeGateway: PaymentGateway = {
  createCheckout: async (order) => ({
    redirectUrl: `https://checkout.example.com/${order._id.toHexString()}`,
    sessionId: `cs_test_${order._id.toHexString()}`,
  }),
  verifySession: async (sessionId) => ({
    paid: true,
    transactionId: `pi_${sessionId}`,
    amount: 42000,
    currency: "bdt",
    method: "stripe",
    gatewayResponse: { sessionId },
  }),
};

const buyerA: AuthUser = { id: new ObjectId().toHexString(), name: "A", email: "a@test.com", role: "user" };
const buyerB: AuthUser = { id: new ObjectId().toHexString(), name: "B", email: "b@test.com", role: "user" };
const sellerId = new ObjectId();
const categoryId = new ObjectId();

const shipping = {
  fullName: "Test Buyer",
  phone: "01700000000",
  address: "House 1, Road 2",
  city: "Dhaka",
};

beforeEach(() => {
  state.listings = [
    {
      _id: new ObjectId(),
      title: "iPhone 12",
      description: "Good phone",
      images: ["https://i.ibb.co/example/phone.jpg"],
      price: 42000,
      categoryId,
      condition: "like-new",
      location: "Dhaka",
      sellerId,
      status: "approved",
      isFeatured: false,
      views: 0,
      isDeleted: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  state.categories = [{ _id: categoryId, name: "Electronics" }];
  state.orders = [];
  state.payments = [];
});

describe("orders and payments", () => {
  it("always uses the database price", async () => {
    const { order } = await createOrderWithCheckout(
      buyerA,
      { listingId: state.listings[0]._id.toHexString(), shippingAddress: shipping },
      fakeGateway,
    );
    expect(order.amount).toBe(42000);
    expect(order.currency).toBe("bdt");
  });

  it("prevents two buyers from reserving the same listing", async () => {
    const listingId = state.listings[0]._id.toHexString();
    await createOrderWithCheckout(buyerA, { listingId, shippingAddress: shipping }, fakeGateway);
    await expect(
      createOrderWithCheckout(buyerB, { listingId, shippingAddress: shipping }, fakeGateway),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("creates only one payment when markOrderPaid is called twice", async () => {
    const { order } = await createOrderWithCheckout(
      buyerA,
      { listingId: state.listings[0]._id.toHexString(), shippingAddress: shipping },
      fakeGateway,
    );
    const verification = {
      paid: true,
      transactionId: "pi_unique_1",
      amount: 42000,
      currency: "bdt",
      method: "stripe",
      gatewayResponse: {},
    };
    const first = await markOrderPaid(order._id.toHexString(), verification);
    const second = await markOrderPaid(order._id.toHexString(), verification);
    expect(first.alreadyPaid).toBe(false);
    expect(second.alreadyPaid).toBe(true);
    expect(state.payments).toHaveLength(1);
    expect(state.listings[0].status).toBe("sold");
  });

  it("rejects mismatched payment amount", async () => {
    const { order } = await createOrderWithCheckout(
      buyerA,
      { listingId: state.listings[0]._id.toHexString(), shippingAddress: shipping },
      fakeGateway,
    );
    await expect(
      markOrderPaid(order._id.toHexString(), {
        paid: true,
        transactionId: "pi_wrong_amount",
        amount: 100,
        currency: "bdt",
        method: "stripe",
        gatewayResponse: {},
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(state.payments).toHaveLength(0);
  });

  it("prevents paying a cancelled order", async () => {
    const { order } = await createOrderWithCheckout(
      buyerA,
      { listingId: state.listings[0]._id.toHexString(), shippingAddress: shipping },
      fakeGateway,
    );
    state.orders[0].status = "cancelled";
    await expect(
      retryOrderPayment(buyerA, order._id.toHexString(), fakeGateway),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("rejects a duplicate transactionId used on a different order", async () => {
    const { order: order1 } = await createOrderWithCheckout(
      buyerA,
      { listingId: state.listings[0]._id.toHexString(), shippingAddress: shipping },
      fakeGateway,
    );
    const secondListingId = new ObjectId();
    state.listings.push({ ...state.listings[0], _id: secondListingId, reservedUntil: undefined, reservedBy: undefined });
    const { order: order2 } = await createOrderWithCheckout(
      buyerB,
      { listingId: secondListingId.toHexString(), shippingAddress: shipping },
      fakeGateway,
    );

    const tx = {
      paid: true,
      transactionId: "pi_shared_tx",
      amount: 42000,
      currency: "bdt",
      method: "stripe",
      gatewayResponse: {},
    };
    await markOrderPaid(order1._id.toHexString(), tx);
    await expect(markOrderPaid(order2._id.toHexString(), tx)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("enforces order transitions and returns 404 to strangers", async () => {
    const { order } = await createOrderWithCheckout(
      buyerA,
      { listingId: state.listings[0]._id.toHexString(), shippingAddress: shipping },
      fakeGateway,
    );
    const id = order._id.toHexString();
    const seller: AuthUser = { id: sellerId.toHexString(), name: "S", email: "s@test.com", role: "seller", sellerStatus: "approved" };

    // Stranger gets 404
    await expect(getMyOrder(buyerB, id)).rejects.toMatchObject({ statusCode: 404 });
    await expect(transitionOrderStatus(buyerB, id, "cancelled")).rejects.toMatchObject({ statusCode: 404 });

    // Illegal transition: pending -> delivered -> 409
    await expect(transitionOrderStatus(buyerA, id, "delivered")).rejects.toMatchObject({ statusCode: 409 });

    // Confirm payment -> seller ships -> buyer delivers
    await markOrderPaid(id, {
      paid: true,
      transactionId: "pi_flow_1",
      amount: 42000,
      currency: "bdt",
      method: "stripe",
      gatewayResponse: {},
    });
    // Buyer cannot ship
    await expect(transitionOrderStatus(buyerA, id, "shipped")).rejects.toMatchObject({ statusCode: 403 });
    await transitionOrderStatus(seller, id, "shipped");
    // Seller cannot mark delivered
    await expect(transitionOrderStatus(seller, id, "delivered")).rejects.toMatchObject({ statusCode: 403 });
    const delivered = await transitionOrderStatus(buyerA, id, "delivered");
    expect(delivered.status).toBe("delivered");
  });
});
