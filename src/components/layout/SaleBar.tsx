"use client";

import { useEffect, useState } from "react";
import { remaining } from "@/lib/countdown";
import { orderByLine } from "@/lib/salePricing";

/** Site-wide sale bar: no code and nothing to claim, because the prices are already lower. */
export function SaleBar({
  headline,
  endsAtIso,
  showCountdown,
  orderBy,
}: {
  headline: string;
  endsAtIso: string;
  showCountdown: boolean;
  /** Optional delivery line ("Order by 20 Dec for delivery before Christmas"); `line` is what the server worked out. */
  orderBy?: { dateIso: string; message: string | null; afterMessage: string | null; line: string | null };
}) {
  const [left, setLeft] = useState<{ text: string; over: boolean } | null>(null); // after mount: avoids a server/browser clock mismatch
  const [deliveryLine, setDeliveryLine] = useState(orderBy?.line ?? null);

  useEffect(() => {
    const tick = () => {
      setLeft(remaining(endsAtIso));
      // Switches to the after-message by itself if the order-by day ends while the page is open.
      if (orderBy) setDeliveryLine(orderByLine({ orderByDate: new Date(orderBy.dateIso), orderByMessage: orderBy.message, afterOrderByMessage: orderBy.afterMessage }));
    };
    tick();
    if (!showCountdown) return;
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [endsAtIso, showCountdown, orderBy]);

  if (left?.over) return null; // the sale ended while the page was open

  const endDate = new Date(endsAtIso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

  return (
    <div className="bg-red-700 px-3 py-2 text-center text-sm text-white" role="region" aria-label="Sale">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <span className="font-semibold">{headline}</span>
        <span className="text-white/90">
          {showCountdown && left && !left.over ? (
            <>Ends in <span className="font-mono font-semibold tabular-nums">{left.text}</span></>
          ) : (
            <>Ends {endDate}</>
          )}
        </span>
      </div>
      {deliveryLine && <p className="mx-auto mt-1 max-w-6xl border-t border-white/20 pt-1 text-xs font-medium text-white/95 sm:text-sm">🚚 {deliveryLine}</p>}
    </div>
  );
}
