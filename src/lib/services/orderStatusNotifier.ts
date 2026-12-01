import "server-only";
import { db } from "@/lib/db";
import type { OrderStatus } from "@prisma/client";
import { notificationService, NOTIFICATION_EVENTS } from "./notificationService";
import { destinationCountryNameFor } from "./destinationCountryService";
import { APP_URL, escapeHtml, renderEmailLayout } from "@/lib/email/emailLayout";

/**
 * Tells the customer (in-app + email + push) when their order reaches a
 * milestone worth knowing about. Called whenever staff move an order's status,
 * directly or through a shipment update. Never throws: a failed email or push
 * must not stop the admin action that triggered it.
 */

const MILESTONES: Partial<Record<OrderStatus, { title: string; line: (country: string) => string }>> = {
  PURCHASED: { title: "🛍️ We've bought your items", line: () => "we've purchased your items from the supplier. Next, they travel to our warehouse." },
  SHIPPED: { title: "📦 Your order has shipped", line: (c) => `your order has left our warehouse and is on its way to ${c}.` },
  CUSTOMS: { title: "🛃 Your order has arrived", line: (c) => `your order has arrived in ${c} and is going through customs clearance.` },
  OUT_FOR_DELIVERY: { title: "🚚 Out for delivery", line: () => "your order is out for delivery. Please keep your phone nearby." },
  DELIVERED: { title: "✅ Your order was delivered", line: () => "your order has been delivered. We hope you love it!" },
};

export async function notifyOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
  const milestone = MILESTONES[status];
  if (!milestone) return;
  try {
    const order = await db.order.findUnique({
      where: { id: orderId },
      select: { orderNumber: true, userId: true, destinationIso: true, user: { select: { email: true, fullName: true } } },
    });
    if (!order) return;
    const country = await destinationCountryNameFor(order.destinationIso);
    const trackUrl = `/track/${order.orderNumber}`;
    const firstName = order.user.fullName.trim().split(/\s+/)[0] || "there";
    const body = `Order ${order.orderNumber}: ${milestone.line(country)}`;

    await notificationService.notify({
      userId: order.userId,
      userContact: order.user.email,
      event: NOTIFICATION_EVENTS.ORDER_STATUS_UPDATE,
      title: milestone.title,
      body,
      url: trackUrl,
      html: await renderEmailLayout({
        eyebrow: "ORDER UPDATE",
        heading: milestone.title,
        bodyHtml: `<p style="margin:0;">Hi ${escapeHtml(firstName)},</p><p style="margin:8px 0 0;">Good news on order <strong>${escapeHtml(order.orderNumber)}</strong>: ${escapeHtml(milestone.line(country))}</p>`,
        cta: { label: "Track your order", url: `${APP_URL}${trackUrl}` },
      }),
      channels: ["IN_APP", "EMAIL", "PUSH"],
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[orderStatusNotifier] failed order=${orderId} status=${status}`, err);
  }
}
