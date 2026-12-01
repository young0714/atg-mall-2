import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { priceWithSale, type SaleRule } from "@/lib/salePricing";
import { getActiveSale } from "@/lib/services/saleService";
import { sendTransactionalEmail } from "@/lib/services/notificationService";
import { sendPushToUser } from "@/lib/services/pushService";
import { APP_URL, escapeHtml, renderEmailLayout } from "@/lib/email/emailLayout";

/**
 * Abandoned-cart reminders. A daily job (Vercel cron, Hobby plan = once a day)
 * calls runCartReminders(). For each signed-in customer's cart that still has
 * items:
 *   reminder 1 — once the cart has been untouched for firstAfterHours
 *   reminder 2 — secondAfterDays after reminder 1 (0 turns it off)
 * Nothing is sent if the customer has ordered since, emptied the cart, opted
 * out, or every item has gone unavailable. Adding to the cart again starts the
 * reminders over. No coupons: the email only links back to the cart. Customers
 * who allowed notifications also get it as a push.
 */

const MAX_CART_AGE_DAYS = 7; // never start reminders for carts older than this (also protects the first run)
const MAX_SENDS_PER_RUN = 60;
const SEND_GAP_MS = 600; // stay well under Resend's rate limit
const DAILY_DRIFT_MS = 2 * 3_600_000; // the daily job can fire anywhere within its hour
const PAID_STATUSES_EXCLUDED = ["PENDING_PAYMENT", "CANCELLED", "REFUNDED"] as const;

export interface CartReminderConfig {
  isActive: boolean;
  firstAfterHours: number;
  secondAfterDays: number;
}

export async function getCartReminderSettings(): Promise<CartReminderConfig & { id: string | null }> {
  const row = await db.cartReminderSettings.findFirst({ orderBy: { updatedAt: "desc" } });
  return row ?? { id: null, isActive: false, firstAfterHours: 3, secondAfterDays: 3 };
}

// --- Unsubscribe links: an HMAC of the user id, so a link only works for its own account. ---

function unsubscribeToken(userId: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(`cart-reminders:${userId}`).digest("base64url").slice(0, 32);
}

export function unsubscribeUrl(userId: string): string {
  return `${APP_URL}/unsubscribe/cart-reminders?u=${encodeURIComponent(userId)}&t=${unsubscribeToken(userId)}`;
}

export function isValidUnsubscribeToken(userId: string, token: string): boolean {
  const expected = Buffer.from(unsubscribeToken(userId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// --- The email ---

const cartInclude = {
  user: { select: { id: true, email: true, fullName: true } },
  items: {
    orderBy: { createdAt: "desc" as const },
    include: {
      product: {
        select: {
          name: true, slug: true, isActive: true, basePriceMinor: true, baseCurrency: true,
          noCoupons: true, sellerId: true, sourcePlatform: true,
          images: { orderBy: { sortOrder: "asc" as const }, take: 1, select: { url: true } },
        },
      },
      variant: { select: { name: true, attributes: true, priceDeltaMinor: true, stock: true } },
    },
  },
};

type ReminderItem = {
  name: string; slug: string; imageUrl: string | null; option: string | null; quantity: number;
  listMinor: number; saleMinor: number; onSale: boolean; currency: Parameters<typeof formatMoney>[1]; lowStock: number | null;
};

function optionLabel(attributes: unknown, fallback: string | null): string | null {
  if (attributes && typeof attributes === "object" && !Array.isArray(attributes)) {
    const parts = Object.values(attributes as Record<string, unknown>).filter((v) => typeof v === "string" && v.trim());
    if (parts.length) return parts.join(" · ");
  }
  return fallback;
}

type CartWithItems = NonNullable<Awaited<ReturnType<typeof loadCart>>>;
function loadCart(cartId: string) {
  return db.cart.findUnique({ where: { id: cartId }, include: cartInclude });
}

/** Items that can still be bought, priced as the shop prices them today (sale included). */
function availableItems(cart: CartWithItems, sale: SaleRule | null): ReminderItem[] {
  return cart.items
    .filter((i) => i.product.isActive && (!i.variant || i.variant.stock > 0))
    .map((i) => {
      const list = i.product.basePriceMinor + (i.variant?.priceDeltaMinor ?? 0);
      const price = priceWithSale(list, i.product, sale);
      const stock = i.variant?.stock ?? null;
      return {
        name: i.product.name,
        slug: i.product.slug,
        imageUrl: i.product.images[0]?.url ?? null,
        option: i.variant ? optionLabel(i.variant.attributes, i.variant.name) : null,
        quantity: i.quantity,
        listMinor: price.listMinor,
        saleMinor: price.saleMinor,
        onSale: price.onSale,
        currency: i.product.baseCurrency,
        lowStock: stock !== null && stock <= 5 ? stock : null,
      };
    });
}

const COPY = {
  1: { subject: "You left something in your cart 🛒", eyebrow: "YOUR CART", heading: "Still thinking it over?", intro: "Your items are saved and waiting for you. Pick up right where you left off." },
  2: { subject: "Your cart is still waiting for you", eyebrow: "YOUR CART", heading: "Your items are still here", intro: "We've kept your cart just as you left it. Complete your order whenever you're ready." },
} as const;

export async function buildReminderEmail(params: { userId: string; firstName: string; stage: 1 | 2; items: ReminderItem[]; saleHeadline: string | null }) {
  const copy = COPY[params.stage];
  const shown = params.items.slice(0, 4);
  const more = params.items.length - shown.length;

  const rows = shown
    .map((it) => {
      const price = it.onSale
        ? `<span style="color:#7f9dc0; text-decoration:line-through; font-size:12px;">${formatMoney(it.listMinor, it.currency)}</span> <strong style="color:#c92a2f;">${formatMoney(it.saleMinor, it.currency)}</strong>`
        : `<strong style="color:#091426;">${formatMoney(it.saleMinor, it.currency)}</strong>`;
      return (
        `<a href="${APP_URL}/product/${it.slug}" style="display:block; text-decoration:none; border:1px solid #e7ddc9; border-radius:10px; padding:10px; margin-top:10px;">` +
        `<table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>` +
        (it.imageUrl ? `<td width="64" style="vertical-align:middle;"><img src="${it.imageUrl}" alt="" width="56" height="56" style="width:56px; height:56px; object-fit:cover; border-radius:8px; display:block;"></td>` : "") +
        `<td style="vertical-align:middle; padding-left:6px;">` +
        `<div style="font-size:14px; font-weight:600; color:#182f4d; line-height:1.3;">${escapeHtml(it.name)}</div>` +
        `<div style="font-size:12px; color:#4f74a0; margin-top:2px;">${it.option ? `${escapeHtml(it.option)} · ` : ""}Qty ${it.quantity}</div>` +
        (it.lowStock !== null ? `<div style="font-size:12px; color:#c92a2f; font-weight:700; margin-top:2px;">Only ${it.lowStock} left in stock</div>` : "") +
        `</td><td style="vertical-align:middle; text-align:right; white-space:nowrap; font-size:14px;">${price}</td>` +
        `</tr></table></a>`
      );
    })
    .join("");

  const saleNote = params.saleHeadline && params.items.some((i) => i.onSale)
    ? `<div style="margin-top:14px; background:#fdecec; color:#b3242a; border-radius:8px; padding:10px 12px; font-size:13px; font-weight:700;">${escapeHtml(params.saleHeadline)}: sale prices apply to the items marked in red.</div>`
    : "";

  const bodyHtml =
    `<p style="margin:0;">Hi ${escapeHtml(params.firstName)},</p><p style="margin:8px 0 0;">${escapeHtml(copy.intro)}</p>` +
    rows +
    (more > 0 ? `<div style="font-size:13px; color:#4f74a0; margin-top:10px;">+ ${more} more item${more === 1 ? "" : "s"} in your cart</div>` : "") +
    saleNote +
    `<p style="margin:14px 0 0; font-size:12px; color:#4f74a0;">Prices and stock can change until you place your order.</p>`;

  const html = await renderEmailLayout({
    eyebrow: copy.eyebrow,
    heading: copy.heading,
    bodyHtml,
    cta: { label: "Return to my cart →", url: `${APP_URL}/cart` },
    footerNoteHtml: `You're getting this because you left items in your ATG Mall cart. <a href="${unsubscribeUrl(params.userId)}" style="color:#7f9dc0;">Unsubscribe from cart reminders</a>`,
  });

  const text =
    `Hi ${params.firstName},\n\n${copy.intro}\n\n` +
    params.items.map((it) => `- ${it.name}${it.option ? ` (${it.option})` : ""} x${it.quantity}: ${formatMoney(it.saleMinor, it.currency)}`).join("\n") +
    `\n\nReturn to your cart: ${APP_URL}/cart\n\nUnsubscribe from cart reminders: ${unsubscribeUrl(params.userId)}`;

  return { subject: copy.subject, html, text };
}

// --- The daily run ---

/** Which reminder (if any) a cart is due, from its timestamps alone. */
export function nextReminder(
  cart: { activityAt: Date; reminderActivityAt: Date | null; reminderStage: number; reminderLastSentAt: Date | null },
  settings: CartReminderConfig,
  now: Date,
): { stage: 1 | 2 } | { skip: string } {
  const sameActivity = cart.reminderActivityAt !== null && cart.reminderActivityAt.getTime() === cart.activityAt.getTime();
  const stageDone = sameActivity ? cart.reminderStage : 0; // added to the cart again = start over
  const idleMs = now.getTime() - cart.activityAt.getTime();
  if (stageDone === 0) {
    if (idleMs < settings.firstAfterHours * 3_600_000) return { skip: "too soon" };
    if (idleMs > MAX_CART_AGE_DAYS * 86_400_000) return { skip: "too old" };
    return { stage: 1 };
  }
  if (stageDone === 1 && settings.secondAfterDays > 0 && cart.reminderLastSentAt) {
    if (now.getTime() - cart.reminderLastSentAt.getTime() < settings.secondAfterDays * 86_400_000 - DAILY_DRIFT_MS) return { skip: "too soon" };
    return { stage: 2 };
  }
  return { skip: "finished" };
}

export interface RunSummary { active: boolean; checked: number; sent: { 1: number; 2: number }; skipped: Record<string, number>; capped: boolean }

export async function runCartReminders(now: Date = new Date()): Promise<RunSummary> {
  const settings = await getCartReminderSettings();
  const summary: RunSummary = { active: settings.isActive, checked: 0, sent: { 1: 0, 2: 0 }, skipped: {}, capped: false };
  if (!settings.isActive) return summary;
  const skip = (why: string) => { summary.skipped[why] = (summary.skipped[why] ?? 0) + 1; };

  const sale = await getActiveSale();
  const oldest = new Date(now.getTime() - MAX_CART_AGE_DAYS * 86_400_000 - settings.secondAfterDays * 86_400_000);

  const carts = await db.cart.findMany({
    where: {
      userId: { not: null },
      items: { some: { createdAt: { gte: oldest } } },
      user: { role: "CUSTOMER", isActive: true, isGuest: false, cartRemindersOptOut: false, deletionRequestedAt: null },
    },
    include: cartInclude,
  });

  for (const cart of carts) {
    if (summary.sent[1] + summary.sent[2] >= MAX_SENDS_PER_RUN) { summary.capped = true; break; }
    summary.checked++;
    if (!cart.user || cart.items.length === 0) { skip("empty"); continue; }

    // Last time the customer touched the cart = newest item added.
    const activityAt = new Date(Math.max(...cart.items.map((i) => i.createdAt.getTime())));
    const decision = nextReminder({ activityAt, reminderActivityAt: cart.reminderActivityAt, reminderStage: cart.reminderStage, reminderLastSentAt: cart.reminderLastSentAt }, settings, now);
    if ("skip" in decision) { skip(decision.skip); continue; }
    const nextStage = decision.stage;

    const orderedSince = await db.order.count({ where: { userId: cart.user.id, createdAt: { gt: activityAt } } });
    if (orderedSince > 0) { skip("ordered since"); continue; }

    const items = availableItems(cart, sale);
    if (items.length === 0) { skip("nothing available"); continue; }

    // Claim the cart first, so a duplicate run (Vercel cron is best-effort) can't send twice.
    const claimed = await db.cart.updateMany({
      where: { id: cart.id, reminderStage: cart.reminderStage, reminderActivityAt: cart.reminderActivityAt },
      data: { reminderStage: nextStage, reminderActivityAt: activityAt, reminderLastSentAt: now },
    });
    if (claimed.count === 0) { skip("claimed elsewhere"); continue; }

    const email = await buildReminderEmail({
      userId: cart.user.id,
      firstName: cart.user.fullName.trim().split(/\s+/)[0] || "there",
      stage: nextStage,
      items,
      saleHeadline: sale?.headline ?? null,
    });
    await sendTransactionalEmail({ to: cart.user.email, subject: email.subject, body: email.text, html: email.html });
    await sendPushToUser(cart.user.id, {
      title: email.subject,
      body: items.length === 1 ? `${items[0].name} is still in your cart.` : `${items[0].name} and ${items.length - 1} more are still in your cart.`,
      url: "/cart",
      tag: "cart-reminder",
    });
    await db.cartReminderLog.create({ data: { cartId: cart.id, userId: cart.user.id, stage: nextStage, itemCount: items.length, sentAt: now } });
    summary.sent[nextStage]++;
    await new Promise((r) => setTimeout(r, SEND_GAP_MS));
  }
  return summary;
}

/** A preview sent to a staff member's own inbox: their own cart if it has items, otherwise featured products. */
export async function sendPreviewTo(staff: { id: string; email: string; fullName: string }, stage: 1 | 2) {
  const sale = await getActiveSale();
  const own = await db.cart.findUnique({ where: { userId: staff.id }, include: cartInclude });
  let items = own ? availableItems(own, sale) : [];
  if (items.length === 0) {
    const featured = await db.product.findMany({
      where: { isActive: true },
      orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
      take: 2,
      select: {
        name: true, slug: true, basePriceMinor: true, baseCurrency: true, noCoupons: true, sellerId: true, sourcePlatform: true,
        images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
      },
    });
    items = featured.map((p) => {
      const price = priceWithSale(p.basePriceMinor, p, sale);
      return { name: p.name, slug: p.slug, imageUrl: p.images[0]?.url ?? null, option: null, quantity: 1, listMinor: price.listMinor, saleMinor: price.saleMinor, onSale: price.onSale, currency: p.baseCurrency, lowStock: null };
    });
  }
  const email = await buildReminderEmail({
    userId: staff.id,
    firstName: staff.fullName.trim().split(/\s+/)[0] || "there",
    stage,
    items,
    saleHeadline: sale?.headline ?? null,
  });
  await sendTransactionalEmail({ to: staff.email, subject: `[Preview] ${email.subject}`, body: email.text, html: email.html });
}

/** Results for the admin page: reminders sent, and customers who ordered within 7 days of one. */
export async function cartReminderStats(days = 30) {
  const since = new Date(Date.now() - days * 86_400_000);
  const logs = await db.cartReminderLog.findMany({ where: { sentAt: { gte: since } }, orderBy: { sentAt: "desc" } });
  const sent = { 1: logs.filter((l) => l.stage === 1).length, 2: logs.filter((l) => l.stage === 2).length };

  // A customer "came back" if they placed a paid order within 7 days after one of their reminders.
  const recovered = new Map<string, { orderNumber: string; totalMinor: number; currency: Parameters<typeof formatMoney>[1]; createdAt: Date }>();
  const byUser = new Map<string, Date[]>();
  for (const l of logs) byUser.set(l.userId, [...(byUser.get(l.userId) ?? []), l.sentAt]);
  for (const [userId, sentTimes] of Array.from(byUser.entries())) {
    const first = new Date(Math.min(...sentTimes.map((d) => d.getTime())));
    const orders = await db.order.findMany({
      where: { userId, createdAt: { gt: first }, status: { notIn: [...PAID_STATUSES_EXCLUDED] } },
      orderBy: { createdAt: "asc" },
      select: { orderNumber: true, totalMinor: true, currency: true, createdAt: true },
    });
    const hit = orders.find((o) => sentTimes.some((s) => o.createdAt > s && o.createdAt.getTime() - s.getTime() <= 7 * 86_400_000));
    if (hit) recovered.set(userId, hit);
  }
  const recoveredTotals = new Map<string, number>();
  for (const o of Array.from(recovered.values())) recoveredTotals.set(o.currency, (recoveredTotals.get(o.currency) ?? 0) + o.totalMinor);

  return {
    sent,
    customers: byUser.size,
    recoveredCustomers: recovered.size,
    recoveredTotals: Array.from(recoveredTotals.entries()).map(([currency, minor]) => formatMoney(minor, currency as Parameters<typeof formatMoney>[1])),
    recent: logs.slice(0, 20),
  };
}
