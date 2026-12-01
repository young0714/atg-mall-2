"use server";

import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { isValidUnsubscribeToken } from "@/lib/services/cartReminderService";

// A button press (not the email link itself) changes the setting, so email
// scanners that pre-open links can't unsubscribe anyone by accident.
export async function setCartRemindersAction(formData: FormData) {
  const u = String(formData.get("u") ?? "");
  const t = String(formData.get("t") ?? "");
  const optOut = formData.get("optOut") === "true";
  if (!u || !t || !isValidUnsubscribeToken(u, t)) redirect("/unsubscribe/cart-reminders?invalid=1");
  await db.user.updateMany({ where: { id: u }, data: { cartRemindersOptOut: optOut } });
  redirect(`/unsubscribe/cart-reminders?u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}&done=${optOut ? "off" : "on"}`);
}
