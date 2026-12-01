import { trackAction } from "@/app/track/actions";

/** "Track your parcel" box near the top of the homepage; opens the /track result page. */
export function HomeTrackBox() {
  return (
    <section className="bg-white">
      <div className="container-atg py-6">
        <div className="flex flex-col gap-4 rounded-xl2 border border-navy-100 bg-navy-50/60 p-4 shadow-sm sm:p-5 lg:flex-row lg:items-center lg:gap-8">
          <div className="flex items-center gap-3 lg:w-80 lg:shrink-0">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-navy-800 text-xl" aria-hidden="true">📦</span>
            <div>
              <h2 className="font-display text-lg font-bold text-navy-900">Track your parcel</h2>
              <p className="text-sm text-navy-500">Order number, tracking number or package code</p>
            </div>
          </div>
          <form action={trackAction} className="flex flex-1 gap-2 rounded-xl bg-white p-1.5 ring-1 ring-navy-100">
            <input
              className="min-w-0 flex-1 rounded-lg px-3 py-2 font-semibold tracking-wide text-navy-900 outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-navy-300"
              type="text"
              name="trackingNumber"
              required
              placeholder="e.g. ATG-NG-2026000123"
              aria-label="Order or tracking number"
            />
            <button type="submit" className="shrink-0 rounded-lg bg-atggreen-500 px-5 py-2 font-bold text-white hover:bg-atggreen-600">
              Track
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
