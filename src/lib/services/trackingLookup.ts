import "server-only";
import { db } from "@/lib/db";
import { trackingService } from "./trackingService";
import { destinationCountryNameFor } from "./destinationCountryService";
import { SHIPPING_METHOD_LABELS } from "@/lib/constants";
import type { OrderStatus, ShippingMethod } from "@prisma/client";

/**
 * One lookup behind the public /track page: accepts an order number, a
 * shipment tracking number or a package code and returns everything the
 * page shows, already in customer-facing words. Items are only included
 * for the signed-in customer who owns the order; anyone else with the
 * number sees status, city-level route and history only.
 */

export interface TrackingView {
  kind: "order" | "shipment";
  number: string;
  statusLabel: string;
  tone: "active" | "done" | "waiting" | "stopped";
  notice: string | null; // e.g. awaiting payment / cancelled
  steps: string[];
  currentStep: number; // index into steps; -1 = not started
  origin: { city: string; country: string };
  destination: { city: string | null; country: string };
  estimatedDelivery: Date | null;
  lastUpdate: { location: string | null; at: Date } | null;
  events: { title: string; description: string; location: string | null; at: Date }[];
  details: { label: string; value: string }[];
  items: { name: string; image: string | null; quantity: number }[] | null;
  credit: string | null; // e.g. DHL's required "Delivered by Deutsche Post DHL Group"
}

const regionName = (iso: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(iso.toUpperCase()) ?? iso;
  } catch {
    return iso;
  }
};

// ATG's own status codes (IN_TRANSIT) become "In transit"; courier sentences (DHL's) are kept as written.
const words = (s: string) => (/^[A-Z_]+$/.test(s) ? s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : s);
const detail = (title: string, description: string) => (description.trim() === title.trim() ? "" : description);

// --- Orders ---

const ORDER_STEPS = ["Ordered", "Purchased", "At warehouse", "Shipped", "Customs", "Out for delivery", "Delivered"];
const ORDER_STEP_OF: Record<OrderStatus, number> = {
  PENDING_PAYMENT: -1,
  PAID: 0,
  PROCESSING: 0,
  PURCHASED: 1,
  SUPPLIER_SHIPPED: 1,
  RECEIVED_AT_WAREHOUSE: 2,
  READY_FOR_SHIPPING: 2,
  SHIPPED: 3,
  IN_TRANSIT: 3,
  CUSTOMS: 4,
  OUT_FOR_DELIVERY: 5,
  DELIVERED: 6,
  CANCELLED: -1,
  REFUNDED: -1,
};
const ORDER_LABEL: Partial<Record<OrderStatus, string>> = {
  PENDING_PAYMENT: "Awaiting payment",
  PAID: "Order confirmed",
  SUPPLIER_SHIPPED: "On the way to our warehouse",
  RECEIVED_AT_WAREHOUSE: "At our warehouse",
  READY_FOR_SHIPPING: "Ready to ship",
  IN_TRANSIT: "In transit",
};

async function orderView(orderNumber: string, viewerUserId: string | null): Promise<TrackingView | null> {
  const order = await db.order.findUnique({
    where: { orderNumber },
    include: {
      address: { select: { city: true, countryIso: true } },
      items: { select: { nameSnapshot: true, imageSnapshot: true, quantity: true } },
      trackingEvents: { orderBy: { occurredAt: "desc" } },
      shipments: { orderBy: { createdAt: "asc" }, take: 1, include: { shippingOrigin: { select: { city: true, countryIso: true } } } },
      packages: {
        select: {
          shipmentLinks: {
            select: { shipment: { select: { trackingNumber: true, method: true, origin: true, estimatedDeliveryAt: true } } },
          },
        },
      },
    },
  });
  if (!order) return null;

  const shipments = order.packages.flatMap((p) => p.shipmentLinks.map((s) => s.shipment));
  const quote = order.shipments[0];
  // Shipment history comes through trackingService, so a DHL-linked shipment shows DHL's live movements here too.
  const live = (await Promise.all(Array.from(new Set(shipments.map((s) => s.trackingNumber))).map((n) => trackingService.track(n)))).filter(
    (r): r is NonNullable<typeof r> => r !== null,
  );
  const events = [
    ...order.trackingEvents.map((e) => ({ title: words(e.status), description: detail(words(e.status), e.description), location: e.location, at: e.occurredAt })),
    ...live.flatMap((r) => r.timeline.map((e) => ({ title: words(e.status), description: detail(words(e.status), e.description), location: e.location, at: new Date(e.occurredAt) }))),
  ]
    .filter((e, i, all) => all.findIndex((o) => o.at.getTime() === e.at.getTime() && o.title === e.title) === i)
    .sort((a, b) => b.at.getTime() - a.at.getTime());

  const originCountryIso = quote?.shippingOrigin?.countryIso ?? "CN";
  const originCity = quote?.shippingOrigin?.city ?? shipments[0]?.origin?.split(",")[0] ?? regionName(originCountryIso);
  const destIso = order.address?.countryIso ?? order.destinationIso;
  const estimate =
    live.find((r) => r.estimatedDeliveryAt)?.estimatedDeliveryAt ??
    (quote ? new Date(order.createdAt.getTime() + quote.estimatedDeliveryDaysMax * 86_400_000) : null);

  const stopped = order.status === "CANCELLED" || order.status === "REFUNDED";
  const isOwner = viewerUserId !== null && viewerUserId === order.userId;
  const method = shipments[0]?.method as ShippingMethod | undefined;

  return {
    kind: "order",
    number: order.orderNumber,
    statusLabel: ORDER_LABEL[order.status] ?? words(order.status),
    tone: order.status === "DELIVERED" ? "done" : stopped ? "stopped" : order.status === "PENDING_PAYMENT" ? "waiting" : "active",
    notice:
      order.status === "PENDING_PAYMENT"
        ? "We're waiting for payment for this order. Tracking starts once it's paid."
        : stopped
          ? `This order was ${order.status === "CANCELLED" ? "cancelled" : "refunded"}.`
          : null,
    steps: ORDER_STEPS,
    currentStep: ORDER_STEP_OF[order.status],
    origin: { city: originCity, country: regionName(originCountryIso) },
    destination: { city: order.address?.city ?? null, country: await destinationCountryNameFor(destIso) },
    estimatedDelivery: order.status === "DELIVERED" || stopped ? null : estimate,
    lastUpdate: events[0] ? { location: events[0].location, at: events[0].at } : null,
    events,
    details: [
      { label: "Order", value: order.orderNumber },
      { label: "Ordered", value: order.createdAt.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) },
      ...(quote ? [{ label: "Shipping", value: `${quote.carrierNameSnapshot} · ${quote.serviceLevelNameSnapshot}` }] : []),
      ...(method ? [{ label: "Method", value: SHIPPING_METHOD_LABELS[method] }] : []),
      ...(shipments[0] ? [{ label: "Shipment", value: shipments[0].trackingNumber }] : []),
      { label: "Items", value: String(order.items.reduce((n, i) => n + i.quantity, 0)) },
    ],
    items: isOwner ? order.items.map((i) => ({ name: i.nameSnapshot, image: i.imageSnapshot, quantity: i.quantity })) : null,
    credit: live.some((r) => r.liveSource === "DHL") ? "Delivered by Deutsche Post DHL Group" : null,
  };
}

// --- Shipments ---

const SHIPMENT_STEPS = ["Ready to ship", "Shipped", "In transit", "Customs", "Out for delivery", "Delivered"];
const SHIPMENT_STEP_OF: Record<string, number> = { READY_TO_SHIP: 0, SHIPPED: 1, IN_TRANSIT: 2, CUSTOMS: 3, OUT_FOR_DELIVERY: 4, DELIVERED: 5 };

/** A live courier status (e.g. from DHL) is free text, so match it loosely; fall back to ATG's own status. */
function shipmentStep(liveStatus: string, ownStatus: string): number {
  const s = liveStatus.toUpperCase().replace(/[\s-]+/g, "_");
  if (s.includes("DELIVERED") && !s.includes("OUT_FOR")) return 5;
  if (s.includes("OUT_FOR_DELIVERY")) return 4;
  if (s.includes("CUSTOMS") || s.includes("CLEARANCE")) return 3;
  if (s.includes("TRANSIT")) return 2;
  return SHIPMENT_STEP_OF[s] ?? SHIPMENT_STEP_OF[ownStatus] ?? 0;
}

async function shipmentView(trackingNumber: string): Promise<TrackingView | null> {
  const result = await trackingService.track(trackingNumber);
  if (!result) return null;
  const shipment = await db.shipment.findUnique({
    where: { trackingNumber: result.trackingNumber },
    select: { status: true, totalWeightGrams: true, shippedAt: true },
  });
  const step = shipmentStep(result.status, shipment?.status ?? "");
  const [originCity, ...rest] = result.origin.split(",").map((p) => p.trim());
  const originCountry = rest.join(", ");
  const events = result.timeline.map((e) => ({ title: words(e.status), description: detail(words(e.status), e.description), location: e.location, at: new Date(e.occurredAt) }));

  return {
    kind: "shipment",
    number: result.trackingNumber,
    statusLabel: SHIPMENT_STEPS[step],
    tone: step === 5 ? "done" : "active",
    notice: null,
    steps: SHIPMENT_STEPS,
    currentStep: step,
    origin: { city: originCity, country: originCountry.length === 2 ? regionName(originCountry) : originCountry || "China" },
    destination: { city: result.destinationCity, country: await destinationCountryNameFor(result.destinationCountry) },
    estimatedDelivery: step === 5 ? null : result.estimatedDeliveryAt,
    lastUpdate: events[0] ? { location: events[0].location ?? result.currentLocation, at: events[0].at } : null,
    events,
    details: [
      { label: "Method", value: SHIPPING_METHOD_LABELS[result.method as ShippingMethod] ?? words(result.method) },
      ...(result.carrierName ? [{ label: "Carrier", value: result.carrierName }] : []),
      ...(result.carrierName && result.carrierTrackingNumber ? [{ label: `${result.carrierName} number`, value: result.carrierTrackingNumber }] : []),
      ...(shipment?.shippedAt ? [{ label: "Shipped", value: shipment.shippedAt.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) }] : []),
      ...(result.packages.length ? [{ label: "Packages", value: String(result.packages.length) }] : []),
      ...(shipment?.totalWeightGrams ? [{ label: "Weight", value: `${(shipment.totalWeightGrams / 1000).toFixed(1)} kg` }] : []),
    ],
    items: null,
    credit: result.liveSource === "DHL" ? "Delivered by Deutsche Post DHL Group" : null,
  };
}

/** Order number, shipment tracking number or package code → what the tracking page shows. */
export async function lookupTracking(raw: string, viewerUserId: string | null): Promise<TrackingView | null> {
  const number = raw.trim().toUpperCase();
  if (!number) return null;

  const pkg = number.startsWith("ATG-PKG-")
    ? await db.package.findUnique({
        where: { packageCode: number },
        select: { order: { select: { orderNumber: true } }, shipmentLinks: { take: 1, select: { shipment: { select: { trackingNumber: true } } } } },
      })
    : null;
  if (pkg) {
    if (pkg.order) return orderView(pkg.order.orderNumber, viewerUserId);
    if (pkg.shipmentLinks[0]) return shipmentView(pkg.shipmentLinks[0].shipment.trackingNumber);
    return null;
  }

  // Shipments and orders share the ATG-XX-... format, so try both.
  return (await shipmentView(number)) ?? (await orderView(number, viewerUserId));
}
