import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import {
  Notification,
  type NotificationCategory,
  type NotificationPortal,
} from "@/models/Notification";
import { User } from "@/models/User";
import { sendWebPushNotifications } from "@/lib/web-push";

export interface NotifyPayload {
  recipientUserId: mongoose.Types.ObjectId | string;
  portal: NotificationPortal;
  businessId?: mongoose.Types.ObjectId | string | null;
  category: NotificationCategory;
  title: string;
  message: string;
  href?: string;
  metadata?: Record<string, unknown>;
}

function sanitizeHref(href?: string): string {
  if (!href) return "";
  const trimmed = href.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed.slice(0, 300);
  }
  return "";
}

export async function notifyUser(payload: NotifyPayload): Promise<void> {
  try {
    await connectDB();
    await Notification.create({
      recipientUserId: new mongoose.Types.ObjectId(payload.recipientUserId),
      portal: payload.portal,
      businessId: payload.businessId
        ? new mongoose.Types.ObjectId(payload.businessId)
        : null,
      category: payload.category,
      title: payload.title.trim().slice(0, 140),
      message: payload.message.trim().slice(0, 500),
      href: sanitizeHref(payload.href),
      isRead: false,
      metadata: payload.metadata ?? {},
    });
    await sendWebPushNotifications([
    {
      recipientUserId: payload.recipientUserId,
      portal: payload.portal,
      title: payload.title,
      message: payload.message,
      href: payload.href,
      category: payload.category,
    },
  ]).catch(() => {});
  } catch (err) {
    console.warn("[NOTIFY_USER_WARN]", err);
  }
}

export async function notifyUsers(payloads: NotifyPayload[]): Promise<void> {
  if (payloads.length === 0) return;
  try {
    await connectDB();
    await Notification.insertMany(
      payloads.map((p) => ({
        recipientUserId: new mongoose.Types.ObjectId(p.recipientUserId),
        portal: p.portal,
        businessId: p.businessId
          ? new mongoose.Types.ObjectId(p.businessId)
          : null,
        category: p.category,
        title: p.title.trim().slice(0, 140),
        message: p.message.trim().slice(0, 500),
        href: sanitizeHref(p.href),
        isRead: false,
        metadata: p.metadata ?? {},
      })),
      { ordered: false }
    );
    await sendWebPushNotifications(
      payloads.map((p) => ({
        recipientUserId: p.recipientUserId,
        portal: p.portal,
        title: p.title,
        message: p.message,
        href: p.href,
        category: p.category,
      }))
    ).catch(() => {});
  } catch (err) {
    console.warn("[NOTIFY_USERS_WARN]", err);
  }
}

export async function notifyAdmins(options: {
  permission?: string;
  category: NotificationCategory;
  title: string;
  message: string;
  href?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await connectDB();

    const query: Record<string, unknown> = {
      portal: "admin",
      status: "active",
    };

    if (options.permission) {
      query.$or = [
        { role: "super_admin" },
        { role: "admin", permissions: options.permission },
      ];
    } else {
      query.role = { $in: ["super_admin", "admin"] };
    }

    const admins = await User.find(query).select("_id").lean();
    if (admins.length === 0) return;

    await notifyUsers(
      admins.map((admin) => ({
        recipientUserId: admin._id,
        portal: "admin" as const,
        category: options.category,
        title: options.title,
        message: options.message,
        href: options.href,
        metadata: options.metadata,
      }))
    );
  } catch (err) {
    console.warn("[NOTIFY_ADMINS_WARN]", err);
  }
}
