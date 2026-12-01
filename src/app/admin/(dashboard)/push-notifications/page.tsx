import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/current-user";
import { PERMISSIONS } from "@/lib/rbac";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { pushIsConfigured } from "@/lib/services/pushService";
import { AUDIENCES, audienceCounts, type Audience } from "@/lib/services/pushCampaignService";
import { sendCampaignAction, sendTestPushAction } from "./actions";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Admin — Send Notification" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

export default async function AdminPushPage({
  searchParams,
}: {
  searchParams: { error?: string; test?: string; sent?: string; title?: string; body?: string; url?: string; audience?: string };
}) {
  await requirePermission(PERMISSIONS.MANAGE_PRODUCTS);
  const [counts, subscribedDevices, recent] = await Promise.all([
    audienceCounts(),
    db.pushSubscription.count(),
    db.pushCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-navy-900">Send Notification</h1>
        <p className="text-sm text-navy-500">
          A promotion to customers who turned on notifications ({counts.all} customers, {subscribedDevices} devices). Each customer gets at most
          one promotion every 24 hours. Order, wallet, airtime and cart notifications are sent automatically and don&apos;t count towards that limit.
        </p>
      </div>

      {!pushIsConfigured() && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">Push keys are not set up on the server yet, so nothing can be sent.</div>}
      {searchParams.error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{searchParams.error}</div>}
      {searchParams.test && <div className="rounded-lg bg-atgblue-50 p-3 text-sm text-atgblue-700">{searchParams.test}</div>}
      {searchParams.sent && <div className="rounded-lg bg-atggreen-50 p-3 text-sm text-atggreen-700">{searchParams.sent}</div>}

      <form className="card space-y-4 p-5">
        <div>
          <label className="label" htmlFor="title">Title (up to 60 characters)</label>
          <input id="title" name="title" maxLength={60} required className="input" defaultValue={searchParams.title ?? ""} placeholder="🎄 Christmas Sale ends soon" />
        </div>
        <div>
          <label className="label" htmlFor="body">Message (up to 160 characters)</label>
          <textarea id="body" name="body" maxLength={160} required rows={2} className="input" defaultValue={searchParams.body ?? ""} placeholder="Up to 30% off hundreds of products. Order by 20 Dec to ship before Christmas." />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="url">Opens this page when tapped</label>
            <input id="url" name="url" className="input" defaultValue={searchParams.url ?? "/shop"} placeholder="/shop" />
            <p className="mt-1 text-xs text-navy-400">A page on atg-mall.com, e.g. /shop, /digital-services, /product/…</p>
          </div>
          <div>
            <label className="label" htmlFor="audience">Send to</label>
            <select id="audience" name="audience" className="input" defaultValue={searchParams.audience ?? "all"}>
              {(Object.keys(AUDIENCES) as Audience[]).map((k) => (
                <option key={k} value={k}>{AUDIENCES[k]} ({counts[k]})</option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-navy-100 pt-4">
          <SubmitButton formAction={sendTestPushAction} className="btn-secondary">Send a test to my devices</SubmitButton>
          <label className="flex items-center gap-2 text-sm text-navy-700">
            <input type="checkbox" name="confirm" value="yes" /> I&apos;ve checked the test, send it to customers
          </label>
          <SubmitButton formAction={sendCampaignAction} className="btn-primary">Send to customers</SubmitButton>
        </div>
      </form>

      <div className="card p-5">
        <p className="mb-3 font-medium text-navy-800">Recent promotions</p>
        {recent.length === 0 ? (
          <p className="text-sm text-navy-500">None sent yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-navy-400"><tr><th className="py-1">Sent</th><th>Title</th><th>Audience</th><th>Customers</th><th>Skipped</th></tr></thead>
            <tbody>
              {recent.map((c) => (
                <tr key={c.id} className="border-t border-navy-100">
                  <td className="py-1.5">{when(c.createdAt)}</td><td>{c.title}</td><td>{AUDIENCES[c.audience as Audience] ?? c.audience}</td><td>{c.userCount}</td><td>{c.skippedRate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
