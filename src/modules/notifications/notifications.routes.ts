import { Router } from "express";
import { ObjectId } from "mongodb";
import { ok } from "../../lib/response.js";
import { authenticate } from "../../middleware/authenticate.js";
import {
  listMyNotifications,
  markAllRead,
  markRead,
  notificationQuerySchema,
} from "./notifications.service.js";

export const notificationRouter = Router();
notificationRouter.use(authenticate);

notificationRouter.get("/", async (req, res) => {
  const query = notificationQuerySchema.parse(req.query);
  const { items, meta } = await listMyNotifications(new ObjectId(req.user!.id), query);
  ok(res, items, "Notifications", meta);
});

notificationRouter.patch("/read-all", async (req, res) => {
  await markAllRead(new ObjectId(req.user!.id));
  ok(res, null, "All notifications marked as read");
});

notificationRouter.patch("/:id/read", async (req, res) => {
  await markRead(new ObjectId(req.user!.id), req.params.id);
  ok(res, null, "Notification marked as read");
});