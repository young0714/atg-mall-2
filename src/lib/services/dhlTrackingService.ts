import "server-only";

/**
 * DHL Shipment Tracking - Unified API client (developer.dhl.com/api-reference/shipment-tracking,
 * spec v1.5.8). One host serves sandbox and production; what you get depends on the key
 * (DHL's demo key returns mocked data only). Auth is a single `DHL-API-Key` header.
 *
 * DHL's allowance is 250 calls a day, at most one every 5 seconds, and they expect each shipment
 * to be tracked about 5-10 times a day, so answers are cached for 2 hours per tracking number
 * (Next.js fetch cache, at most 12 lookups a day) instead of calling DHL on every page view. DHL's terms: show "Delivered by Deutsche Post DHL Group" wherever this
 * data is displayed, use it only for your own or your customers' real shipments, never next
 * to advertising, and don't keep it more than 30 days after delivery (nothing here stores it).
 */

const DEFAULT_BASE_URL = "https://api-eu.dhl.com/track";
const CACHE_SECONDS = 2 * 60 * 60; // DHL asks for about 5-10 lookups per shipment per day

export function isDhlTrackingConfigured(): boolean {
  return !!process.env.DHL_API_KEY;
}

interface DhlAddress {
  countryCode?: string;
  postalCode?: string;
  addressLocality?: string;
}

interface DhlStatus {
  timestamp: string;
  location?: { address?: DhlAddress };
  statusCode: "pre-transit" | "transit" | "delivered" | "failure" | "unknown" | string;
  status?: string; // short title
  description?: string; // human-readable detail
  remark?: string;
}

interface DhlTrackResponse {
  shipments?: {
    id: string;
    service?: string;
    origin?: { address?: DhlAddress };
    destination?: { address?: DhlAddress };
    status: DhlStatus;
    estimatedTimeOfDelivery?: string;
    events?: DhlStatus[];
  }[];
}

export interface DhlTrackingResult {
  trackingNumber: string;
  statusCode: string;
  status: string;
  currentLocation: string | null;
  origin: { city: string | null; countryCode: string | null };
  destination: { city: string | null; countryCode: string | null };
  estimatedDeliveryAt: Date | null;
  timeline: { status: string; location: string | null; description: string; occurredAt: Date; statusCode: string }[];
}

/** DHL often writes the city in capitals with the country ("LAGOS - NIGERIA"); keep the city, tidy the case. */
function cityOf(address?: DhlAddress): string | null {
  const raw = address?.addressLocality?.split(" - ")[0]?.trim();
  if (!raw) return null;
  return raw === raw.toUpperCase() ? raw.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : raw;
}

function formatLocation(address?: DhlAddress): string | null {
  if (!address) return null;
  return [cityOf(address), address.countryCode].filter(Boolean).join(", ") || null;
}

// For some services "status" is a checkpoint code (Express: "OK", "AR", "DF"; eCommerce: "600"), not words, so use the description then.
const isCode = (v: string) => /^[A-Z0-9]{1,4}$/.test(v.trim());
const titleOf = (s: DhlStatus) => (s.status && !isCode(s.status) ? s.status : s.description) || s.statusCode;
const detailOf = (s: DhlStatus) => s.description || s.remark || s.status || s.statusCode;

/** Never throws: any failure (network, 404, bad key, rate limit, odd response) returns null and the caller keeps ATG's own data. */
export async function getDhlTracking(trackingNumber: string): Promise<DhlTrackingResult | null> {
  const apiKey = process.env.DHL_API_KEY;
  if (!apiKey) return null;
  const baseUrl = process.env.DHL_API_BASE_URL || DEFAULT_BASE_URL;

  try {
    const res = await fetch(`${baseUrl}/shipments?trackingNumber=${encodeURIComponent(trackingNumber.trim())}&language=en`, {
      headers: { "DHL-API-Key": apiKey, Accept: "application/json" },
      next: { revalidate: CACHE_SECONDS, tags: [`dhl:${trackingNumber.trim()}`] },
    });
    if (!res.ok) {
      // eslint-disable-next-line no-console
      console.error(`[dhlTracking] ${res.status} for ${trackingNumber}`);
      return null;
    }

    const data: DhlTrackResponse = await res.json();
    const s = data.shipments?.[0];
    if (!s) return null;

    return {
      trackingNumber: s.id,
      statusCode: s.status.statusCode,
      status: titleOf(s.status),
      currentLocation: formatLocation(s.status.location?.address),
      // DHL hides origin/destination for some shipments (they need the recipient's postal code), so fall back
      // to the movement history: the earliest event is where it started, and a delivered parcel's last event is where it went.
      ...(() => {
        const events = (s.events ?? []).filter((e) => e.location?.address?.countryCode).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
        const first = events[0]?.location?.address;
        const last = s.status.statusCode === "delivered" ? (s.status.location?.address?.countryCode ? s.status.location.address : events[events.length - 1]?.location?.address) : undefined;
        const o = s.origin?.address?.countryCode ? s.origin.address : first;
        const d = s.destination?.address?.countryCode ? s.destination.address : last;
        return {
          origin: { city: cityOf(o), countryCode: o?.countryCode ?? null },
          destination: { city: cityOf(d), countryCode: d?.countryCode ?? null },
        };
      })(),
      estimatedDeliveryAt: s.estimatedTimeOfDelivery ? new Date(s.estimatedTimeOfDelivery) : null,
      timeline: (s.events ?? []).map((e) => ({
        status: titleOf(e),
        location: formatLocation(e.location?.address),
        description: detailOf(e),
        occurredAt: new Date(e.timestamp),
        statusCode: e.statusCode,
      })),
    };
  } catch {
    return null;
  }
}

/** DHL's status, in ATG's shipment statuses (DHL only says pre-transit/transit/delivered, so customs and out-for-delivery come from the wording). */
export function dhlToShipmentStatus(r: Pick<DhlTrackingResult, "statusCode" | "status" | "timeline">): "READY_TO_SHIP" | "SHIPPED" | "IN_TRANSIT" | "CUSTOMS" | "OUT_FOR_DELIVERY" | "DELIVERED" | null {
  if (r.statusCode === "delivered") return "DELIVERED";
  const latest = `${r.status} ${r.timeline[0]?.description ?? ""}`.toLowerCase();
  if (r.statusCode === "transit") {
    if (/with delivery courier|out for delivery|on vehicle for delivery/.test(latest)) return "OUT_FOR_DELIVERY";
    if (/customs|clearance/.test(latest)) return "CUSTOMS";
    return r.timeline.length > 1 ? "IN_TRANSIT" : "SHIPPED";
  }
  if (r.statusCode === "pre-transit") return "READY_TO_SHIP";
  return null; // failure / unknown: keep ATG's own status
}
