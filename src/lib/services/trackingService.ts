import "server-only";
import { db } from "@/lib/db";
import { getDhlTracking, isDhlTrackingConfigured, dhlToShipmentStatus } from "./dhlTrackingService";
import { getFedexTracking } from "./fedexTrackingService";

/**
 * TrackingService — resolves an ATG tracking number (e.g. ATG-NG-2026000123)
 * to its shipment, packages, and event timeline.
 *
 * Primarily reads ATG's own `Shipment`/`TrackingEvent` tables, populated by
 * warehouse/shipping staff via the admin console (see warehouseService.ts).
 * Manual entries are always the system of record — nothing here writes
 * courier data back to the DB. When a shipment is linked to a live-API
 * carrier (Shipment.carrier, e.g. DHL/FedEx) and its manual entries have
 * gone stale (see STALE_AFTER_MS below), this falls back to a live courier
 * lookup for just that one request's response, so a customer never sees a
 * "no updates yet" page just because staff haven't logged anything recently.
 */

const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

const LIVE_TRACKING_BY_CARRIER_CODE: Record<string, (trackingNumber: string) => Promise<{
  status: string;
  currentLocation: string | null;
  timeline: { status: string; location: string | null; description: string; occurredAt: Date }[];
} | null>> = {
  DHL: getDhlTracking,
  FEDEX: getFedexTracking,
};
export interface TrackingResult {
  trackingNumber: string;
  status: string;
  method: string;
  destinationCountry: string;
  destinationCity: string | null;
  estimatedDeliveryAt: Date | null;
  currentLocation: string | null;
  timeline: {
    status: string;
    location: string | null;
    description: string;
    occurredAt: Date;
  }[];
  packages: {
    packageCode: string;
    status: string;
    weightGrams: number | null;
  }[];
  origin: string; // "City, Country"
  carrierName: string | null;
  carrierTrackingNumber: string | null;
  liveSource: "DHL" | "FEDEX" | null; // whose live data is shown (DHL's terms require crediting them)
}

export interface TrackingService {
  track(trackingNumber: string): Promise<TrackingResult | null>;
}

class DefaultTrackingService implements TrackingService {
  async track(trackingNumber: string): Promise<TrackingResult | null> {
    const shipment = await db.shipment.findUnique({
      where: { trackingNumber: trackingNumber.trim().toUpperCase() },
      include: {
        trackingEvents: { orderBy: { occurredAt: "desc" } },
        packages: { include: { package: true } },
        carrier: true,
      },
    });
    if (!shipment) return null;

    const latestEvent = shipment.trackingEvents[0];
    const isStale = !latestEvent || Date.now() - latestEvent.occurredAt.getTime() > STALE_AFTER_MS;

    let liveStatus = shipment.status as string;
    let liveLocation: string | null = latestEvent?.location ?? shipment.origin;
    let liveTimeline = shipment.trackingEvents.map((e) => ({
      status: e.status,
      location: e.location,
      description: e.description,
      occurredAt: e.occurredAt,
    }));

    let liveSource: TrackingResult["liveSource"] = null;
    let liveEta: Date | null = null;
    let liveOrigin: string | null = null;
    let liveDestinationCity: string | null = null;
    const carrierCode = shipment.carrier?.code ?? null;

    if (carrierCode === "DHL" && shipment.carrierTrackingNumber && isDhlTrackingConfigured()) {
      const dhl = await getDhlTracking(shipment.carrierTrackingNumber);
      if (dhl) {
        liveSource = "DHL";
        // Furthest along wins: staff can mark something DHL hasn't reported yet, and vice versa.
        const order = ["READY_TO_SHIP", "SHIPPED", "IN_TRANSIT", "CUSTOMS", "OUT_FOR_DELIVERY", "DELIVERED"];
        const dhlStatus = dhlToShipmentStatus(dhl);
        if (dhlStatus && order.indexOf(dhlStatus) > order.indexOf(shipment.status)) liveStatus = dhlStatus;
        liveLocation = dhl.currentLocation ?? liveLocation;
        liveEta = dhl.estimatedDeliveryAt;
        if (dhl.origin.city) liveOrigin = [dhl.origin.city, dhl.origin.countryCode].filter(Boolean).join(", ");
        liveDestinationCity = dhl.destination.city;
        const dhlEvents = dhl.timeline.map((e) => ({ status: e.status, location: e.location, description: e.description, occurredAt: e.occurredAt }));
        liveTimeline = [...dhlEvents, ...liveTimeline].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
      }
    } else {
      const liveProvider = carrierCode ? LIVE_TRACKING_BY_CARRIER_CODE[carrierCode] : undefined;
      if (isStale && shipment.status !== "DELIVERED" && liveProvider && shipment.carrier?.isLiveApiEnabled && shipment.carrierTrackingNumber) {
        const live = await liveProvider(shipment.carrierTrackingNumber);
        if (live) {
          liveSource = carrierCode === "FEDEX" ? "FEDEX" : null;
          liveStatus = live.status;
          liveLocation = live.currentLocation ?? liveLocation;
          liveTimeline = live.timeline;
        }
      }
    }

    return {
      trackingNumber: shipment.trackingNumber,
      status: liveStatus,
      method: shipment.method,
      destinationCountry: shipment.destinationCountryIso,
      destinationCity: shipment.destinationCity ?? liveDestinationCity,
      estimatedDeliveryAt: liveEta ?? shipment.estimatedDeliveryAt,
      currentLocation: liveLocation,
      timeline: liveTimeline,
      packages: shipment.packages.map((sp) => ({
        packageCode: sp.package.packageCode,
        status: sp.package.status,
        weightGrams: sp.package.weightGrams,
      })),
      origin: liveOrigin ?? shipment.origin,
      carrierName: shipment.carrier?.name ?? null,
      carrierTrackingNumber: shipment.carrierTrackingNumber,
      liveSource,
    };
  }
}

export const trackingService: TrackingService = new DefaultTrackingService();

/** Generates an ATG-style tracking/order number, e.g. ATG-NG-2026000123 */
export function generateAtgNumber(prefix: "ATG" | "ATG-PKG" | "ATG-CONS", destinationIso: string): string {
  const countryCode = destinationIso.trim().toUpperCase();
  const year = new Date().getFullYear();
  const random = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${countryCode}-${year}${random}`;
}
