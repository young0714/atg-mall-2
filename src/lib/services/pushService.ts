import "server-only";
import { setVapidDetails, sendNotification, WebPushError } from "web-push";
import { db } from "@/lib/db";

/**
 * Web Push (VAPID) sender. Free, no third-party service: the browser's own
 * push service (Google for Chrome/Android, Apple for iPhone home-screen apps)
 * delivers it. In the Android app the notification shows as "ATG Mall"
 * (the app package includes Trusted Web Activity notification delegation).
 *
 * Env: NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
 * Without them every send is a silent no-op, so nothing breaks.
 */

export interface PushMessage {
  title: string;
  body: string;
  url?: string; // opened when the notification is tapped (path on atg-mall.com)
  tag?: string; // a newer notification with the same tag replaces the older one
}

let configured: boolean | null = null;
function ready(): boolean {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  configured = !!(pub && priv);
  if (configured) setVapidDetails(process.env.VAPID_SUBJECT || "mailto:support@apexterraglobal.com", pub!, priv!);
  return configured;
}

export const pushIsConfigured = () => ready();

/** Sends to every device the customer allowed. Returns how many devices it reached. Never throws. */
export async function sendPushToUser(userId: string, message: PushMessage): Promise<number> {
  if (!ready()) return 0;
  const subs = await db.pushSubscription.findMany({ where: { userId } });
  let reached = 0;
  for (const sub of subs) {
    try {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({ title: message.title, body: message.body, url: message.url ?? "/", tag: message.tag }),
        { TTL: 60 * 60 * 24 * 3, urgency: "normal", timeout: 10_000 },
      );
      reached++;
      await db.pushSubscription.update({ where: { id: sub.id }, data: { lastSentAt: new Date() } });
    } catch (err) {
      // 404/410: the device unsubscribed or the subscription expired, so forget it.
      if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) {
        await db.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
      } else {
        // eslint-disable-next-line no-console
        console.error(`[push] send failed user=${userId} status=${err instanceof WebPushError ? err.statusCode : "?"}`);
      }
    }
  }
  return reached;
}
