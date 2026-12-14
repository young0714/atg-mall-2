import { requirePermission } from "@/lib/auth/current-user";
import { PERMISSIONS } from "@/lib/rbac";
import { Field, Input, Select } from "@/components/ui/Form";
import { getActiveDestinationCountries } from "@/lib/services/destinationCountryService";
import { isoToFlagEmoji } from "@/lib/constants";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { createCourierShipmentAction } from "../actions";
import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Admin — Shipment from Courier Number" };
export const dynamic = "force-dynamic";

export default async function CourierShipmentPage({ searchParams }: { searchParams: { error?: string } }) {
  await requirePermission(PERMISSIONS.MANAGE_SHIPMENTS);
  const countries = await getActiveDestinationCountries();

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link href="/admin/shipments" className="text-sm text-atgblue-600">← Shipments</Link>
        <h1 className="mt-1 text-2xl font-display font-bold text-navy-900">Shipment from a DHL tracking number</h1>
        <p className="text-sm text-navy-500">
          For a parcel already sent with DHL. ATG Mall gives it its own tracking number, and the customer&apos;s tracking page shows DHL&apos;s
          live movement history (refreshed every 30 minutes), with the route and status filled in from DHL. Only use it for your own or your
          customers&apos; real shipments: that&apos;s a condition of DHL&apos;s tracking service.
        </p>
      </div>
      {searchParams.error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{searchParams.error}</div>}

      <form action={createCourierShipmentAction} className="card space-y-4 p-6">
        <Field label="DHL tracking number" htmlFor="carrierTrackingNumber" required hint="The waybill number on the DHL label or receipt, e.g. 1234567890">
          <Input id="carrierTrackingNumber" name="carrierTrackingNumber" required autoComplete="off" />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Destination country" htmlFor="destinationCountryIso">
            <Select id="destinationCountryIso" name="destinationCountryIso" defaultValue="AUTO">
              <option value="AUTO">Use DHL&apos;s destination</option>
              {countries.map((c) => (
                <option key={c.isoCode} value={c.isoCode}>{isoToFlagEmoji(c.isoCode)} {c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Destination city (optional)" htmlFor="destinationCity" hint="Leave empty to use DHL's">
            <Input id="destinationCity" name="destinationCity" />
          </Field>
        </div>
        <SubmitButton className="btn-primary" pendingText="Checking with DHL…">Check with DHL &amp; create tracking number</SubmitButton>
      </form>
    </div>
  );
}
