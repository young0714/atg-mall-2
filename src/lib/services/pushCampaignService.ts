import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { sendPushToUser } from "./pushService";

/** Promotions from Admin -> Send Notification. Each customer gets at most one promotion per 24 hours. */

export const AUDIENCES = {
  all: "Everyone with notifications on",
  NG: "Customers in Nigeria",
  GM: "Customers in The Gambia",
  buyers90: "Ordered in the last 90 days",
} as const;
export type Audience = keyof typeof AUDIENCES;

const PROMO_GAP_MS = 24 * 3_600_000;

function audienceWhere(audience: Audience): Prisma.UserWhereInput {
  const base: Prisma.UserWhereInput = { role: "CUSTOMER", isActive: true, deletionRequestedAt: null, pushSubscriptions: { some: {} } };
  if (audience === "NG" || audience === "GM") {
    return { ...base, OR: [{ addresses: { some: { countryIso: audience } } }, { orders: { some: { destinationIso: audience } } }] };
  }
  if (audience === "buyers90") {
    return { ...base, orders: { some: { createdAt: { gte: new Date(Date.now() - 90 * 86_400_000) }, status: { notIn: ["PENDING_PAYMENT", "CANCELLED"] } } } };
  }
  return base;
}

export async function audienceCounts(): Promise<Record<Audience, number>> {
  const keys = Object.keys(AUDIENCES) as Audience[];
  const counts = await Promise.all(keys.map((k) => db.user.count({ where: audienceWhere(k) })));
  return Object.fromEntries(keys.map((k, i) => [k, counts[i]])) as Record<Audience, number>;
}

export async function sendPushCampaign(params: { title: string; body: string; url: string; audience: Audience; staffId: string }) {
  const now = Date.now();
  const users = await db.user.findMany({ where: audienceWhere(params.audience), select: { id: true, lastPromoPushAt: true } });
  const due = users.filter((u) => !u.lastPromoPushAt || now - u.lastPromoPushAt.getTime() >= PROMO_GAP_MS);
  let devices = 0;
  let reachedUsers = 0;
  for (let i = 0; i < due.length; i += 10) {
    const batch = due.slice(i, i + 10);
    const results = await Promise.all(batch.map((u) => sendPushToUser(u.id, { title: params.title, body: params.body, url: params.url, tag: "promo" })));
    const reached = batch.filter((_, j) => results[j] > 0).map((u) => u.id);
    devices += results.reduce((a, b) => a + b, 0);
    reachedUsers += reached.length;
    if (reached.length) await db.user.updateMany({ where: { id: { in: reached } }, data: { lastPromoPushAt: new Date() } });
  }
  return db.pushCampaign.create({
    data: {
      title: params.title,
      body: params.body,
      url: params.url,
      audience: params.audience,
      sentCount: devices,
      userCount: reachedUsers,
      skippedRate: users.length - due.length,
      createdById: params.staffId,
    },
  });
}
