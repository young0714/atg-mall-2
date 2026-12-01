import { PullToRefresh } from "@/components/ui/PullToRefresh";
import { TrackingResultView, TrackingSearch } from "@/components/tracking/TrackingResultView";
import { lookupTracking } from "@/lib/services/trackingLookup";
import { getCurrentUser } from "@/lib/auth/current-user";
import { trackAction } from "../actions";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Track Your Order", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function TrackResultPage({ params }: { params: { trackingNumber: string } }) {
  const number = decodeURIComponent(params.trackingNumber).trim().toUpperCase();
  const user = await getCurrentUser();
  const view = await lookupTracking(number, user?.id ?? null);

  return (
    <PullToRefresh>
      <TrackingSearch action={trackAction} defaultValue={number} />
      <div className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
        {view ? (
          <TrackingResultView view={view} />
        ) : (
          <div className="card p-10 text-center">
            <p className="text-lg font-semibold text-navy-900">We couldn&apos;t find that number</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-navy-500">
              Nothing matches <strong>{number}</strong>. Check the number and try again. If you think it&apos;s right, tap the WhatsApp
              button or <a href="/contact" className="text-atgblue-600 underline">contact us</a>.
            </p>
          </div>
        )}
      </div>
    </PullToRefresh>
  );
}
