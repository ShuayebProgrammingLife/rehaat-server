import type { Document } from "mongodb";
import type {
  CategoryDoc,
  ListingDoc,
  MessageDoc,
  NotificationDoc,
  OrderDoc,
  PaymentDoc,
  ReviewDoc,
  SellerApplicationDoc,
} from "../types/models.js";
import { getDb } from "./db.js";

export const categoriesCol = async () => (await getDb()).collection<CategoryDoc>("categories");
export const listingsCol = async () => (await getDb()).collection<ListingDoc>("listings");
export const messagesCol = async () => (await getDb()).collection<MessageDoc>("messages");
export const notificationsCol = async () =>
  (await getDb()).collection<NotificationDoc>("notifications");
export const ordersCol = async () => (await getDb()).collection<OrderDoc>("orders");
export const paymentsCol = async () => (await getDb()).collection<PaymentDoc>("payments");
export const reviewsCol = async () => (await getDb()).collection<ReviewDoc>("reviews");
export const sellerApplicationsCol = async () =>
  (await getDb()).collection<SellerApplicationDoc>("sellerApplications");
export const usersCol = async () => (await getDb()).collection<Document>("users");