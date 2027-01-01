import * as webpushModule from "web-push";
import mongoose from "mongoose";
import { PushSubscription } from "@/models/PushSubscription";

type WebPushLib = typeof webpushModule;

const webpush: WebPushLib =
  typeof webpushModule.setVapidDetails === "function"
    ? webpushModule
    : ((webpushModule as unknown as { default?: WebPushLib }).default ??
        webpushModule);

export interface WebPushPayload {
  recipientUserId: mongoose.Types.ObjectId | string;
  portal?: string;
  title: string;
  message: string;
  href?: string;
  category?: string;
}

let vapidConfigured = false;
let vapidWarningLogged = false;

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;

  if (!webpush || typeof webpush.setVapidDetails !== "function") {
    console.error("[WEB_PUSH] web-push module did not expose setVapidDetails.");
    return false;
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || "";
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:support@servicehub.local";

  if (!publicKey || !privateKey) {
    if (!vapidWarningLogged) {
      vapidWarningLogged = true;
      console.warn(
        "[WEB_PUSH] Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY. Web Push skipped."
      );
    }
    return false;
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

export async function sendWebPushNotifications(
  items: WebPushPayload[]
): Promise<{ sent: number; failed: number; pruned: number }> {
  if (!items.length || !ensureVapidConfigured()) {
    return { sent: 0, failed: 0, pruned: 0 };
  }

  const userIds = Array.from(
    new Set(items.map((item) => item.recipientUserId.toString()))
  )
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  if (userIds.length === 0) {
    return { sent: 0, failed: 0, pruned: 0 };
  }

  const subscriptions = await PushSubscription.find({
    userId: { $in: userIds },
    isActive: true,
  }).lean();

  if (subscriptions.length === 0) {
    return { sent: 0, failed: 0, pruned: 0 };
  }

  const subsByUser = new Map<string, typeof subscriptions>();
  for (const sub of subscriptions) {
    const uid = sub.userId.toString();
    const list = subsByUser.get(uid) ?? [];
    list.push(sub);
    subsByUser.set(uid, list);
  }

  const expiredIds: mongoose.Types.ObjectId[] = [];
  let sent = 0;
  let failed = 0;

  const tasks: Promise<void>[] = [];

  for (const item of items) {
    const uid = item.recipientUserId.toString();
    const userSubs = subsByUser.get(uid) ?? [];

    for (const sub of userSubs) {
      // Only deliver to matching portal if specified on the notification
      if (item.portal && sub.portal && sub.portal !== item.portal) {
        continue;
      }

      const payloadString = JSON.stringify({
        title: item.title,
        body: item.message,
        url: item.href || "/",
        tag: `sh-${item.category || "general"}-${Date.now()}`,
        category: item.category || "general",
      });

      tasks.push(
        webpush
          .sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.keys.p256dh,
                auth: sub.keys.auth,
              },
            },
            payloadString,
            {
              TTL: 3600,
              urgency: "high",
            }
          )
          .then(() => {
            sent += 1;
          })
          .catch((err: unknown) => {
            failed += 1;
            const statusCode = (err as { statusCode?: number })?.statusCode;
            if (statusCode === 404 || statusCode === 410) {
              expiredIds.push(sub._id);
            } else {
              console.warn(
                `[WEB_PUSH_ERR] status=${statusCode ?? "unknown"}`,
                (err as Error)?.message
              );
            }
          })
      );
    }
  }

  await Promise.allSettled(tasks);

  if (expiredIds.length > 0) {
    await PushSubscription.deleteMany({ _id: { $in: expiredIds } }).catch(
      () => {}
    );
  }

  return { sent, failed, pruned: expiredIds.length };
}
