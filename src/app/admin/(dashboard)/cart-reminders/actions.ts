"use server";

import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/current-user";
import { PERMISSIONS } from "@/lib/rbac";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sendPreviewTo } from "@/lib/services/cartReminderService";

export async function saveCartReminderSettingsAction(formData: FormData) {
  const staff = await requirePermission(PERMISSIONS.MANAGE_PRODUCTS);
  const firstAfterHours = Number(formData.get("firstAfterHours"));
  const secondAfterDays = Number(formData.get("secondAfterDays"));
  if (!Number.isInteger(firstAfterHours) || firstAfterHours < 1 || firstAfterHours > 72) redirect("/admin/cart-reminders?error=" + encodeURIComponent("First reminder: choose 1 to 72 hours."));
  if (!Number.isInteger(secondAfterDays) || secondAfterDays < 0 || secondAfterDays > 14) redirect("/admin/cart-reminders?error=" + encodeURIComponent("Second reminder: choose 0 to 14 days."));

  const data = { isActive: formData.get("isActive") === "true", firstAfterHours, secondAfterDays };
  const existing = await db.cartReminderSettings.findFirst({ orderBy: { updatedAt: "desc" } });
  const row = existing ? await db.cartReminderSettings.update({ where: { id: existing.id }, data }) : await db.cartReminderSettings.create({ data });
  await db.auditLog.create({
    data: {
      actorId: staff.id,
      action: "CART_REMINDERS_SAVED",
      entityType: "CartReminderSettings",
      entityId: row.id,
      summary: `Cart reminders ${row.isActive ? "on" : "off"}: first after ${row.firstAfterHours}h, second after ${row.secondAfterDays} day(s)`,
    },
  });
  revalidatePath("/admin/cart-reminders");
  redirect("/admin/cart-reminders?saved=1");
}

export async function sendCartReminderPreviewAction(formData: FormData) {
  const staff = await requirePermission(PERMISSIONS.MANAGE_PRODUCTS);
  const stage = formData.get("stage") === "2" ? 2 : 1;
  await sendPreviewTo({ id: staff.id, email: staff.email, fullName: staff.fullName }, stage);
  redirect(`/admin/cart-reminders?preview=${encodeURIComponent(staff.email)}`);
}
