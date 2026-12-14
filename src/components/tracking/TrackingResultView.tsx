import Link from "next/link";
import type { TrackingView } from "@/lib/services/trackingLookup";
import { formatDateTime } from "@/lib/utils";

const longDate = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const TONE: Record<TrackingView["tone"], string> = {
  active: "bg-atgblue-50 text-atgblue-700",
  done: "bg-atggreen-50 text-atggreen-700",
  waiting: "bg-gold-50 text-gold-700",
  stopped: "bg-red-50 text-red-700",
};

/** Route from origin to destination, with the plane placed by progress (quadratic curve, 400×80 box). */
function RouteMap({ progress }: { progress: number }) {
  const t = Math.min(1, Math.max(0, progress));
  const x = (1 - t) ** 2 * 10 + 2 * (1 - t) * t * 200 + t ** 2 * 390;
  const y = (1 - t) ** 2 * 65 + 2 * (1 - t) * t * -15 + t ** 2 * 65;
  return (
    <div className="relative h-20" aria-hidden="true">
      <svg viewBox="0 0 400 80" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <path d="M10 65 Q200 -15 390 65" fill="none" className="stroke-navy-100" strokeWidth={3} strokeDasharray="6 6" vectorEffect="non-scaling-stroke" />
        <path d="M10 65 Q200 -15 390 65" fill="none" className="stroke-atggreen-500" strokeWidth={3.5} pathLength={100} strokeDasharray="100" strokeDashoffset={100 * (1 - t)} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-navy-800" style={{ left: "2.5%", top: "81%" }} />
      <span className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-navy-800 bg-white" style={{ left: "97.5%", top: "81%" }} />
      <span
        className="absolute grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-navy-800 text-xs text-white shadow"
        style={{ left: `${(x / 400) * 100}%`, top: `${(y / 80) * 100}%` }}
      >
        {t >= 1 ? "✓" : "✈"}
      </span>
    </div>
  );
}

function ProgressSteps({ steps, current, stopped }: { steps: string[]; current: number; stopped: boolean }) {
  const last = steps.length - 1;
  const fill = current <= 0 ? 0 : (current / last) * 100;
  return (
    <div className="relative mt-6">
      <div className="absolute left-3 right-3 top-[11px] h-1 rounded bg-navy-100" />
      <div className="absolute left-3 top-[11px] h-1 rounded bg-atggreen-500 transition-all" style={{ width: `calc(${fill}% - ${(fill / 100) * 24}px)` }} />
      <ol className="relative flex justify-between">
        {steps.map((label, i) => {
          const done = !stopped && (i < current || current === last);
          const now = !stopped && i === current && current !== last;
          return (
            <li key={label} className="flex w-0 flex-1 flex-col items-center">
              <span
                className={`grid h-6 w-6 place-items-center rounded-full border-[3px] text-[11px] font-bold text-white ${
                  done ? "border-atggreen-500 bg-atggreen-500" : now ? "border-atggreen-500 bg-white ring-4 ring-atggreen-500/20" : "border-navy-100 bg-white"
                }`}
              >
                {done ? "✓" : ""}
              </span>
              <span className={`mt-1.5 max-w-[4.5rem] text-center text-[10px] font-semibold leading-tight sm:text-xs ${done || now ? "text-navy-900" : "text-navy-400"}`}>
                {label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function TrackingResultView({ view }: { view: TrackingView }) {
  const stopped = view.tone === "stopped";
  const progress = view.currentStep < 0 ? 0 : view.currentStep / (view.steps.length - 1);

  return (
    <div className="space-y-5">
      <div className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-navy-400">{view.kind === "order" ? "Order number" : "Tracking number"}</p>
            <p className="font-display text-xl font-extrabold tracking-wide text-navy-900 sm:text-2xl">{view.number}</p>
          </div>
          <div className="text-right">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${TONE[view.tone]}`}>
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {view.statusLabel}
            </span>
            {view.estimatedDelivery && (
              <p className="mt-1.5 text-sm text-navy-500">
                Estimated delivery: <strong className="text-navy-900">{longDate(view.estimatedDelivery)}</strong>
              </p>
            )}
          </div>
        </div>

        {view.notice && <p className={`mt-4 rounded-lg px-3 py-2 text-sm ${TONE[view.tone]}`}>{view.notice}</p>}

        <div className="mt-5 grid grid-cols-2 items-end gap-x-4 sm:grid-cols-[auto_1fr_auto]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-navy-400">Ships from</p>
            <p className="text-lg font-bold text-navy-900">{view.origin.city}</p>
            <p className="text-sm text-navy-500">{view.origin.country}</p>
          </div>
          <div className="col-span-2 row-start-2 mt-2 sm:col-span-1 sm:row-start-auto sm:mt-0 sm:px-2">
            <RouteMap progress={stopped ? 0 : progress} />
          </div>
          <div className="text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-navy-400">Delivering to</p>
            <p className="text-lg font-bold text-navy-900">{view.destination.city ?? view.destination.country}</p>
            <p className="text-sm text-navy-500">{view.destination.city ? view.destination.country : " "}</p>
          </div>
        </div>

        {view.lastUpdate && (
          <p className="mt-2 text-center text-sm text-navy-500">
            Last update: {view.lastUpdate.location && <strong className="text-navy-900">{view.lastUpdate.location} · </strong>}
            {formatDateTime(view.lastUpdate.at)}
          </p>
        )}

        <ProgressSteps steps={view.steps} current={view.currentStep} stopped={stopped} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="card p-5 sm:p-6">
          <h2 className="mb-4 font-semibold text-navy-900">{view.kind === "order" ? "Order history" : "Shipment history"}</h2>
          {view.events.length === 0 ? (
            <p className="text-sm text-navy-400">No updates yet. We&apos;ll add them here as your {view.kind} moves.</p>
          ) : (
            <ol>
              {view.events.map((e, i) => (
                <li key={`${e.at.toISOString()}-${i}`} className="relative pb-5 pl-7 last:pb-0">
                  {i < view.events.length - 1 && <span className="absolute left-[6px] top-4 bottom-0 w-0.5 bg-navy-100" />}
                  <span className={`absolute left-0 top-1 h-3.5 w-3.5 rounded-full border-[2.5px] ${i === 0 ? "border-atggreen-500 bg-atggreen-500" : "border-navy-400 bg-white"}`} />
                  <p className="text-sm font-semibold text-navy-900">{e.title}</p>
                  <p className="text-xs text-navy-400">
                    {formatDateTime(e.at)}
                    {e.location && ` · ${e.location}`}
                  </p>
                  <p className="mt-0.5 whitespace-pre-line text-sm text-navy-600">{e.description}</p>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="space-y-5">
          {view.items && view.items.length > 0 && (
            <div className="card p-5">
              <h2 className="mb-3 font-semibold text-navy-900">Your items</h2>
              <ul className="space-y-2.5">
                {view.items.map((it, i) => (
                  <li key={i} className="flex items-center gap-3">
                    {it.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={it.image} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-navy-100 object-cover" />
                    ) : (
                      <span className="h-12 w-12 shrink-0 rounded-lg bg-navy-50" />
                    )}
                    <span className="text-sm text-navy-800">
                      {it.name} <span className="text-navy-400">× {it.quantity}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="card p-5">
            <h2 className="mb-2 font-semibold text-navy-900">{view.kind === "order" ? "Order details" : "Shipment details"}</h2>
            <dl className="text-sm">
              {view.details.map((d) => (
                <div key={d.label} className="flex justify-between gap-3 border-b border-navy-100 py-2 last:border-0">
                  <dt className="text-navy-500">{d.label}</dt>
                  <dd className="text-right font-semibold text-navy-900">{d.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          {view.kind === "order" && !view.items && (
            <p className="text-xs text-navy-400">
              Your order? <Link href="/login" className="text-atgblue-600 underline">Sign in</Link> to see the items too.
            </p>
          )}
        </div>
      </div>
      {view.credit && <p className="text-sm font-medium text-navy-600">{view.credit}</p>}
      <p className="text-xs text-navy-400">Times are shown in West Africa / UTC time. Questions about a delivery? Tap the WhatsApp button and we&apos;ll help.</p>
    </div>
  );
}

/** Navy search band at the top of both tracking pages. */
export function TrackingSearch({ action, defaultValue }: { action: (fd: FormData) => void | Promise<void>; defaultValue?: string }) {
  return (
    <div className="bg-navy-800">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:py-10">
        <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">Track your order</h1>
        <p className="mt-1 text-sm text-navy-200">Enter your order number, tracking number or package code.</p>
        <form action={action} className="mt-4 flex max-w-xl gap-2 rounded-xl bg-white p-1.5 shadow-lg">
          <input
            className="min-w-0 flex-1 rounded-lg px-3 py-2 font-semibold tracking-wide text-navy-900 outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-navy-300"
            type="text"
            name="trackingNumber"
            required
            defaultValue={defaultValue}
            placeholder="e.g. ATG-NG-2026000123"
            aria-label="Order or tracking number"
          />
          <button type="submit" className="shrink-0 rounded-lg bg-atggreen-500 px-5 py-2 font-bold text-white hover:bg-atggreen-600">
            Track
          </button>
        </form>
      </div>
    </div>
  );
}
