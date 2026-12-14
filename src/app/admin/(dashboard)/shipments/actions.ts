"use server";

import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/current-user";
import { PERMISSIONS } from "@/lib/rbac";
import { generateAtgNumber } from "@/lib/services/trackingService";
import type { OrderStatus, PackageStatus, ShipmentStatus, ShippingMethod } from "@prisma/client";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { notifyOrderStatus } from "@/lib/services/orderStatusNotifier";
import { getDhlTracking, isDhlTrackingConfigured, dhlToShipmentStatus } from "@/lib/services/dhlTrackingService";

// ShipmentStatus and OrderStatus/PackageStatus share most literal values but
// are NOT identical enums (e.g. ShipmentStatus.READY_TO_SHIP corresponds to
// OrderStatus.READY_FOR_SHIPPING) — never cast one enum to another blindly.
const SHIPMENT_TO_PACKAGE_STATUS: Record<ShipmentStatus, PackageStatus> = {
  READY_TO_SHIP: "READY_TO_SHIP",
  SHIPPED: "SHIPPED",
  IN_TRANSIT: "IN_TRANSIT",
  CUSTOMS: "CUSTOMS",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
};

const SHIPMENT_TO_ORDER_STATUS: Record<ShipmentStatus, OrderStatus> = {
  READY_TO_SHIP: "READY_FOR_SHIPPING",
  SHIPPED: "SHIPPED",
  IN_TRANSIT: "IN_TRANSIT",
  CUSTOMS: "CUSTOMS",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
};

export async function createShipmentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.MANAGE_SHIPMENTS);

  const packageIds = formData.getAll("packageIds").map(String);
  const method = String(formData.get("method")) as ShippingMethod;
  const destinationCountryIso = String(formData.get("destinationCountryIso")).trim().toUpperCase();
  const destinationCity = String(formData.get("destinationCity") || "") || undefined;

  if (packageIds.length === 0) {
    redirect("/admin/shipments/new?error=Select+at+least+one+package");
  }

  const packages = await db.package.findMany({ where: { id: { in: packageIds } } });
  const totalWeightGrams = packages.reduce((sum, p) => sum + (p.weightGrams ?? 0), 0);
  const trackingNumber = generateAtgNumber("ATG", destinationCountryIso);

  const shipment = await db.shipment.create({
    data: {
      trackingNumber,
      method,
      destinationCountryIso,
      destinationCity,
      status: "READY_TO_SHIP",
      totalWeightGrams,
      packages: { create: packageIds.map((packageId) => ({ packageId })) },
    },
  });

  await db.package.updateMany({ where: { id: { in: packageIds } }, data: { status: "READY_TO_SHIP", shippingMethod: method } });

  for (const packageId of packageIds) {
    const pkg = packages.find((p) => p.id === packageId);
    await db.trackingEvent.create({
      data: {
        shipmentId: shipment.id,
        packageId,
        orderId: pkg?.orderId ?? undefined,
        status: "READY_TO_SHIP",
        location: "ATG China Warehouse",
        description: `Shipment ${trackingNumber} created for this package.`,
      },
    });
  }

  revalidatePath("/admin/shipments");
  redirect(`/admin/shipments/${shipment.id}`);
}

/** Optional — lets staff link a shipment to a courier once it's actually handed off, enabling trackingService's live-tracking fallback for it. */
export async function setShipmentCarrierAction(formData: FormData) {
  await requirePermission(PERMISSIONS.MANAGE_SHIPMENTS);
  const shipmentId = String(formData.get("shipmentId"));
  const carrierId = String(formData.get("carrierId") || "") || null;
  const carrierTrackingNumber = String(formData.get("carrierTrackingNumber") || "").trim() || null;

  await db.shipment.update({ where: { id: shipmentId }, data: { carrierId, carrierTrackingNumber } });

  revalidatePath(`/admin/shipments/${shipmentId}`);
}

export async function addTrackingEventAction(formData: FormData) {
  await requirePermission(PERMISSIONS.MANAGE_SHIPMENTS);
  const shipmentId = String(formData.get("shipmentId"));
  const status = String(formData.get("status")) as ShipmentStatus;
  const location = String(formData.get("location") || "") || undefined;
  const description = String(formData.get("description") || `Shipment status updated to ${status.replaceAll("_", " ")}.`);

  const shipment = await db.shipment.findUniqueOrThrow({ where: { id: shipmentId }, include: { packages: true } });

  await db.shipment.update({
    where: { id: shipmentId },
    data: {
      status,
      shippedAt: status === "SHIPPED" ? new Date() : undefined,
      deliveredAt: status === "DELIVERED" ? new Date() : undefined,
    },
  });

  await db.trackingEvent.create({ data: { shipmentId, status, location, description } });

  const packageIds = shipment.packages.map((p) => p.packageId);
  const packageStatus = SHIPMENT_TO_PACKAGE_STATUS[status];
  await db.package.updateMany({ where: { id: { in: packageIds } }, data: { status: packageStatus } });
  for (const packageId of packageIds) {
    await db.trackingEvent.create({ data: { packageId, status: packageStatus, location, description } });
  }

  // Keep any linked orders' status roughly aligned with shipment progress.
  const orderIds = (await db.package.findMany({ where: { id: { in: packageIds } }, select: { orderId: true } }))
    .map((p) => p.orderId)
    .filter((id): id is string => !!id);
  if (orderIds.length > 0) {
    const orderStatus = SHIPMENT_TO_ORDER_STATUS[status];
    const changing = await db.order.findMany({ where: { id: { in: orderIds }, status: { not: orderStatus } }, select: { id: true } });
    await db.order.updateMany({ where: { id: { in: orderIds } }, data: { status: orderStatus } });
    // Customers hear about it only when their order's status actually moved.
    for (const o of changing) await notifyOrderStatus(o.id, orderStatus);
  }

  revalidatePath(`/admin/shipments/${shipmentId}`);
  revalidatePath("/admin/packages");
}

/**
 * Creates an ATG shipment from a parcel already sent with a courier (DHL for now): no warehouse
 * packages needed. ATG gets its own tracking number; origin, destination, status and the
 * movement history come from DHL's live tracking (trackingService.ts merges them in).
 */
export async function createCourierShipmentAction(formData: FormData) {
  await requirePermission(PERMISSIONS.MANAGE_SHIPMENTS);
  const fail = (m: string): never => redirect(`/admin/shipments/courier?error=${encodeURIComponent(m)}`);

  const carrierTrackingNumber = String(formData.get("carrierTrackingNumber") ?? "").replace(/\s+/g, "").trim();
  const destinationChoice = String(formData.get("destinationCountryIso") ?? "AUTO").trim().toUpperCase();
  const destinationCityInput = String(formData.get("destinationCity") ?? "").trim() || null;
  if (!carrierTrackingNumber) fail("Enter the DHL tracking number.");

  const existing = await db.shipment.findFirst({ where: { carrierTrackingNumber }, select: { id: true } });
  if (existing) redirect(`/admin/shipments/${existing.id}?existing=1`);

  const carrier = await db.carrier.findUnique({ where: { code: "DHL" } });
  if (!carrier) fail("There is no carrier with code DHL. Add it in Admin → Carriers first.");
  if (!isDhlTrackingConfigured()) fail("DHL tracking isn't set up on the server (DHL_API_KEY is missing).");

  const dhl = await getDhlTracking(carrierTrackingNumber);
  if (!dhl) fail(`DHL didn't return anything for ${carrierTrackingNumber}. Check the number. If it's right, the DHL key may be a test key, or DHL's daily limit was reached.`);

  const destinationCountryIso = destinationChoice !== "AUTO" ? destinationChoice : dhl!.destination.countryCode?.toUpperCase();
  if (!destinationCountryIso) fail("DHL doesn't say where this parcel is going. Choose the destination country.");

  const originName = dhl!.origin.countryCode ? (new Intl.DisplayNames(["en"], { type: "region" }).of(dhl!.origin.countryCode) ?? dhl!.origin.countryCode) : null;
  const origin = [dhl!.origin.city, originName].filter(Boolean).join(", ") || "—";
  const status = (dhlToShipmentStatus(dhl!) ?? "READY_TO_SHIP") as ShipmentStatus;
  const firstMove = dhl!.timeline.length ? new Date(Math.min(...dhl!.timeline.map((e) => e.occurredAt.getTime()))) : null;
  const trackingNumber = generateAtgNumber("ATG", destinationCountryIso!);

  const shipment = await db.shipment.create({
    data: {
      trackingNumber,
      method: "COURIER",
      origin,
      destinationCountryIso: destinationCountryIso!,
      destinationCity: destinationCityInput ?? dhl!.destination.city,
      status,
      carrierId: carrier!.id,
      carrierTrackingNumber,
      estimatedDeliveryAt: dhl!.estimatedDeliveryAt,
      shippedAt: status !== "READY_TO_SHIP" ? firstMove : null,
      deliveredAt: status === "DELIVERED" ? dhl!.timeline[0]?.occurredAt ?? new Date() : null,
    },
  });
  await db.trackingEvent.create({
    data: {
      shipmentId: shipment.id,
      status: "REGISTERED",
      location: origin === "—" ? null : origin,
      description: `Shipment registered with ATG Mall (${carrier!.name} ${carrierTrackingNumber}).`,
      occurredAt: firstMove ?? new Date(),
    },
  });

  revalidatePath("/admin/shipments");
  redirect(`/admin/shipments/${shipment.id}?created=1`);
}
