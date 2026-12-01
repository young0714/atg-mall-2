import { db } from "@/lib/db";
import { Container, Section } from "@/components/ui/Section";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { isValidUnsubscribeToken } from "@/lib/services/cartReminderService";
import { setCartRemindersAction } from "./actions";
import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Cart reminder emails", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function CartRemindersUnsubscribePage({ searchParams }: { searchParams: { u?: string; t?: string; done?: string; invalid?: string } }) {
  const { u = "", t = "", done } = searchParams;
  const valid = !searchParams.invalid && !!u && !!t && isValidUnsubscribeToken(u, t);
  const user = valid ? await db.user.findUnique({ where: { id: u }, select: { cartRemindersOptOut: true } }) : null;

  return (
    <Section className="!py-16">
      <Container className="max-w-lg">
        <div className="card p-8 text-center">
          <h1 className="text-xl font-display font-bold text-navy-900">Cart reminder emails</h1>
          {!user ? (
            <p className="mt-3 text-sm text-navy-500">
              This link isn&apos;t valid. Please use the link from your most recent email, or contact support.
            </p>
          ) : (
            <>
              <p className="mt-3 text-sm text-navy-600">
                {done === "off" && "Done. You won't get any more cart reminder emails. "}
                {done === "on" && "Done. Cart reminder emails are back on. "}
                {user.cartRemindersOptOut
                  ? "Cart reminders are off for your account. Order and account emails are not affected."
                  : "We send at most two short reminders when items are left in your cart."}
              </p>
              <form action={setCartRemindersAction} className="mt-6">
                <input type="hidden" name="u" value={u} />
                <input type="hidden" name="t" value={t} />
                <input type="hidden" name="optOut" value={user.cartRemindersOptOut ? "false" : "true"} />
                <SubmitButton className={user.cartRemindersOptOut ? "btn-secondary" : "btn-primary"}>
                  {user.cartRemindersOptOut ? "Turn cart reminders back on" : "Unsubscribe from cart reminders"}
                </SubmitButton>
              </form>
            </>
          )}
          <Link href="/" className="mt-6 inline-block text-sm text-atgblue-600">Back to ATG Mall</Link>
        </div>
      </Container>
    </Section>
  );
}
