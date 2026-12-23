import type { Filter, ObjectId } from "mongodb";
import { z } from "zod";
import { notificationsCol, usersCol } from "../../lib/collections.js";
import { sendEmailNotification } from "../../lib/email.js";
import { pageMeta, paginationSchema } from "../../lib/pagination.js";
import { toObjectId } from "../../lib/object-id.js";
import { AppError } from "../../middleware/error.js";
import type { NotificationDoc } from "../../types/models.js";

export const notificationQuerySchema = paginationSchema.extend({
  unread: z.enum(["true", "false"]).optional(),
});

export async function notify(input: {
  userId: ObjectId;
  type: string;
  title: string;
  message: string;
  link?: string;
}) {
  try {
    const col = await notificationsCol();
    await col.insertOne({ ...input, isRead: false, createdAt: new Date() } as NotificationDoc);
    const user = await (await usersCol()).findOne({ _id: input.userId }, { projection: { email: 1 } });
    if (typeof user?.email === "string") {
      void sendEmailNotification({
        to: user.email,
        subject: `ReHaat: ${input.title}`,
        text: input.message,
      });
    }
  } catch (err) {
    // A failed notification must never break the action that triggered it.
    console.error("Failed to create notification:", err);
  }
}

export async function listMyNotifications(userId: ObjectId, query: z.infer<typeof notificationQuerySchema>) {
  const { page, limit, unread } = query;
  const filter: Filter<NotificationDoc> = { userId };
  if (unread === "true") filter.isRead = false;

  const col = await notificationsCol();
  const [items, total, unreadCount] = await Promise.all([
    col.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    col.countDocuments(filter),
    col.countDocuments({ userId, isRead: false }),
  ]);
  return { items, meta: { ...pageMeta(total, page, limit), unreadCount } };
}

export async function markRead(userId: ObjectId, id: string) {
  const col = await notificationsCol();
  const result = await col.updateOne({ _id: toObjectId(id, "notification id"), userId }, { $set: { isRead: true } });
  if (result.matchedCount === 0) throw new AppError(404, "Notification not found");
}

export async function markAllRead(userId: ObjectId) {
  const col = await notificationsCol();
  await col.updateMany({ userId, isRead: false }, { $set: { isRead: true } });
}