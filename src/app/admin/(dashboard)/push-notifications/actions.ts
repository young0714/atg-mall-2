"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/current-user";
import { PERMISSIONS } from "@/lib/rbac";
import { sendPushToUser } from "@/lib/services/pushService";
import { AUDIENCES, sendPushCampaign, type Audience } from "@/lib/services/pushCampaignService";

function readForm(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim().slice(0, 60);
  const body = String(formData.get("body") ?? "").trim().slice(0, 160);
  let url = String(formData.get("url") ?? "/").trim() || "/";
  if (!url.startsWith("/")) url = "/"; // only pages on atg-mall.com
  const audience = String(formData.get("audience") ?? "all") as Audience;
  return { title, body, url, audience: audience in AUDIENCES ? audience : ("all" as Audience) };
}

const back = (params: Record<string, string>) => redirect(`/admin/push-notifications?${new URLSearchParams(params).toString()}`);

export async function sendTestPushAction(formData: FormData) {
  const staff = await requirePermission(PERMISSIONS.MANAGE_PRODUCTS);
  const f = readForm(formData);
  if (!f.title || !f.body) back({ error: "Add a title and a message first." });
  const reached = await sendPushToUser(staff.id, { title: f.title, body: f.body, url: f.url, tag: "promo-test" });
  back({
    test: reached > 0 ? `Test sent to ${reached} of your device(s).` : "None of your devices have notifications on. Turn them on in your account (My Account → Notifications) on your phone, then try again.",
    title: f.title, body: f.body, url: f.url, audience: f.audience,
  });
}

export async function sendCampaignAction(formData: FormData) {
  const staff = await requirePermission(PERMISSIONS.MANAGE_PRODUCTS);
  const f = readForm(formData);
  if (!f.title || !f.body) back({ error: "Add a title and a message first." });
  if (formData.get("confirm") !== "yes") back({ error: "Tick the confirmation box to send to customers.", title: f.title, body: f.body, url: f.url, audience: f.audience });
  const campaign = await sendPushCampaign({ ...f, staffId: staff.id });
  await db.auditLog.create({
    data: {
      actorId: staff.id,
      action: "PUSH_CAMPAIGN_SENT",
      entityType: "PushCampaign",
      entityId: campaign.id,
      summary: `Push "${f.title}" to ${AUDIENCES[f.audience]}: ${campaign.userCount} customers, ${campaign.sentCount} devices, ${campaign.skippedRate} skipped (daily limit)`,
    },
  });
  revalidatePath("/admin/push-notifications");
  back({ sent: `Sent to ${campaign.userCount} customer(s) on ${campaign.sentCount} device(s).${campaign.skippedRate ? ` ${campaign.skippedRate} skipped: already had a promotion in the last 24 hours.` : ""}` });
}
