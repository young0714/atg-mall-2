"use server";

import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current-user";

/** Saves this device's push subscription for the signed-in customer (moves it over if another account used the device). */
export async function savePushSubscriptionAction(sub: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent: string) {
  const user = await getCurrentUser();
  if (!user) return { ok: false as const };
  if (!sub?.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys?.auth) return { ok: false as const };
  await db.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { userId: user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent.slice(0, 300) },
    update: { userId: user.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: userAgent.slice(0, 300) },
  });
  return { ok: true as const };
}

export async function removePushSubscriptionAction(endpoint: string) {
  const user = await getCurrentUser();
  if (!user || !endpoint) return { ok: false as const };
  await db.pushSubscription.deleteMany({ where: { endpoint, userId: user.id } });
  return { ok: true as const };
}
