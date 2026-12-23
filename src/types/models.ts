import type { ObjectId } from "mongodb";

export const CONDITIONS = ["new", "like-new", "used", "refurbished"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const LISTING_STATUSES = ["pending", "approved", "rejected", "sold"] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export interface CategoryDoc {
  _id: ObjectId;
  name: string;
  slug: string;
  description: string;
  image: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListingDoc {
  _id: ObjectId;
  title: string;
  description: string;
  images: string[];
  price: number;
  categoryId: ObjectId;
  condition: Condition;
  location: string;
  sellerId: ObjectId;
  status: ListingStatus;
  rejectionReason?: string;
  isFeatured: boolean;
  views: number;
  isDeleted: boolean;
  deletedAt?: Date;
  reservedBy?: ObjectId;
  reservedUntil?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ["unpaid", "paid", "failed", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface ShippingAddress {
  fullName: string;
  phone: string;
  address: string;
  city: string;
  notes?: string;
}

export interface OrderDoc {
  _id: ObjectId;
  buyerId: ObjectId;
  sellerId: ObjectId;
  listingId: ObjectId;
  snapshot: {
    title: string;
    price: number;
    image: string;
    categoryName: string;
  };
  amount: number;
  currency: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  shippingAddress: ShippingAddress;
  reservedUntil: Date;
  timeline: Array<{ status: OrderStatus; at: Date }>;
  checkoutSessionId?: string;
  refundRequest?: {
    reason: string;
    status: "pending" | "approved" | "rejected";
    requestedAt: Date;
    decidedAt?: Date;
    rejectionReason?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface ReviewDoc {
  _id: ObjectId;
  orderId: ObjectId;
  reviewerId: ObjectId;
  sellerId: ObjectId;
  listingId: ObjectId;
  rating: number;
  comment: string;
  createdAt: Date;
}

export interface PaymentDoc {
  _id: ObjectId;
  orderId: ObjectId;
  transactionId: string;
  amount: number;
  currency: string;
  method: string;
  status: "pending" | "paid" | "failed" | "refunded";
  gatewayResponse: Record<string, unknown>;
  createdAt: Date;
}

export const APPLICATION_STATUSES = ["pending", "approved", "rejected"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export interface SellerApplicationDoc {
  _id: ObjectId;
  userId: ObjectId;
  businessName: string;
  businessDescription: string;
  nidOrDocument: string;
  status: ApplicationStatus;
  rejectionReason?: string;
  reviewedBy?: ObjectId;
  reviewedAt?: Date;
  createdAt: Date;
}

export interface NotificationDoc {
  _id: ObjectId;
  userId: ObjectId;
  type: string;
  title: string;
  message: string;
  link?: string;
  isRead: boolean;
  createdAt: Date;
}

export interface MessageDoc {
  _id: ObjectId;
  listingId: ObjectId;
  senderId: ObjectId;
  receiverId: ObjectId;
  text: string;
  createdAt: Date;
}