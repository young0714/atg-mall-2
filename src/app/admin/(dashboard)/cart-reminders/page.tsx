import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth/current-user";
import { PERMISSIONS } from "@/lib/rbac";
import { Badge } from "@/components/ui/Badge";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { cartReminderStats, getCartReminderSettings } from "@/lib/services/cartReminderService";
import { saveCartReminderSettingsAction, sendCartReminderPreviewAction } from "./actions";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Admin — Cart Reminders" };
export const dynamic = "force-dynamic";

const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

export default async function AdminCartRemindersPage({ searchParams }: { searchParams: { saved?: string; error?: string; preview?: string } }) {
  await requirePermission(PERMISSIONS.MANAGE_PRODUCTS);
  const [settings, stats] = await Promise.all([getCartReminderSettings(), cartReminderStats(30)]);
  const people = await db.user.findMany({
    where: { id: { in: Array.from(new Set(stats.recent.map((l) => l.userId))) } },
    select: { id: true, fullName: true, email: true },
  });
  const person = new Map(people.map((p) => [p.id, p]));

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-display font-bold text-navy-900">Cart Reminders</h1>
          <Badge tone={settings.isActive ? "green" : "neutral"}>{settings.isActive ? "On" : "Off"}</Badge>
        </div>
        <p className="text-sm text-navy-500">
          Emails signed-in customers who leave items in their cart. Runs once a day at about 6pm Lagos / 5pm Banjul time. Stops as soon as
          they order, empty their cart or unsubscribe. No coupon: the email links back to their cart, with sale prices shown where they apply.
        </p>
      </div>

      {searchParams.saved && <div className="rounded-lg bg-atggreen-50 p-3 text-sm text-atggreen-700">Saved.</div>}
      {searchParams.error && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{searchParams.error}</div>}
      {searchParams.preview && <div className="rounded-lg bg-atgblue-50 p-3 text-sm text-atgblue-700">Preview sent to {searchParams.preview}. Check your inbox (and spam folder).</div>}

      <div className="card p-5">
        <form action={saveCartReminderSettingsAction} className="space-y-4">
          <label className="flex items-center gap-2 text-sm font-medium text-navy-800">
            <input type="checkbox" name="isActive" value="true" defaultChecked={settings.isActive} /> Send cart reminders
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="firstAfterHours">Reminder 1: cart untouched for at least</label>
              <div className="flex items-center gap-2 text-sm">
                <input id="firstAfterHours" name="firstAfterHours" type="number" min={1} max={72} defaultValue={settings.firstAfterHours} className="input w-24" /> hours
              </div>
              <p className="mt-1 text-xs text-navy-400">Sent at the next daily run after that. Carts older than 7 days are never emailed.</p>
            </div>
            <div>
              <label className="label" htmlFor="secondAfterDays">Reminder 2: days after reminder 1</label>
              <div className="flex items-center gap-2 text-sm">
                <input id="secondAfterDays" name="secondAfterDays" type="number" min={0} max={14} defaultValue={settings.secondAfterDays} className="input w-24" /> days
              </div>
              <p className="mt-1 text-xs text-navy-400">0 = only one reminder.</p>
            </div>
          </div>
          <SubmitButton className="btn-primary">Save</SubmitButton>
        </form>
      </div>

      <div className="card p-5">
        <p className="font-medium text-navy-800">Send yourself a preview</p>
        <p className="text-sm text-navy-500">Goes only to your own email. Uses your own cart if it has items, otherwise two shop products.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <form action={sendCartReminderPreviewAction}><input type="hidden" name="stage" value="1" /><SubmitButton className="btn-secondary">Preview reminder 1</SubmitButton></form>
          <form action={sendCartReminderPreviewAction}><input type="hidden" name="stage" value="2" /><SubmitButton className="btn-secondary">Preview reminder 2</SubmitButton></form>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="card p-4"><p className="text-xs uppercase tracking-wide text-navy-400">Reminders sent (30 days)</p><p className="text-2xl font-display font-bold text-navy-900">{stats.sent[1] + stats.sent[2]}</p><p className="text-xs text-navy-400">{stats.sent[1]} first · {stats.sent[2]} second</p></div>
        <div className="card p-4"><p className="text-xs uppercase tracking-wide text-navy-400">Customers reminded</p><p className="text-2xl font-display font-bold text-navy-900">{stats.customers}</p></div>
        <div className="card p-4"><p className="text-xs uppercase tracking-wide text-navy-400">Came back &amp; ordered</p><p className="text-2xl font-display font-bold text-navy-900">{stats.recoveredCustomers}</p><p className="text-xs text-navy-400">Paid order within 7 days of a reminder</p></div>
        <div className="card p-4"><p className="text-xs uppercase tracking-wide text-navy-400">Those orders</p><p className="text-lg font-display font-bold text-navy-900">{stats.recoveredTotals.join(" + ") || "—"}</p></div>
      </div>

      <div className="card p-5">
        <p className="mb-3 font-medium text-navy-800">Recent reminders</p>
        {stats.recent.length === 0 ? (
          <p className="text-sm text-navy-500">None sent yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-navy-400"><tr><th className="py-1">Sent</th><th>Reminder</th><th>Items</th><th>Customer</th></tr></thead>
            <tbody>
              {stats.recent.map((l) => (
                <tr key={l.id} className="border-t border-navy-100"><td className="py-1.5">{when(l.sentAt)}</td><td>{l.stage === 1 ? "First" : "Second"}</td><td>{l.itemCount}</td><td>{person.get(l.userId)?.fullName ?? "?"} <span className="text-navy-400">{person.get(l.userId)?.email}</span></td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
