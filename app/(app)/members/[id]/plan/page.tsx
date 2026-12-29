import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { sellPlan } from "@/app/actions";
import { Form } from "@/components/form";
import { SaleFields } from "@/components/sale-fields";
import { addDays, date, rupees, today, unusedValue } from "@/lib/format";
import { requireRole } from "@/lib/session";
import type { MemberRow, Plan } from "@/lib/types";
export const metadata: Metadata = { title: "Sell a plan" };
export default async function SellPlan({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ change?: string; pt?: string }> }) {
  const { db, gym } = await requireRole("owner", "reception");
  const { id } = await params;
  const { change, pt } = await searchParams;
  const [o, plans] = await Promise.all([
    db.rpc("member_overview", { p_gym: gym.id }).eq("id", id).maybeSingle(),
    db.from("plans").select().eq("gym_id", gym.id).eq("active", true).eq("kind", pt ? "pt" : "membership").order("months").order("price_paise"),
  ]);
  const m = o.data as MemberRow | null;
  if (!m) notFound();
  const running = m.status === "active" || m.status === "expiring";
  const replacing = !!change && running && m.membership_id;
  let credit = 0;
  if (replacing) {
    const { data: s } = await db.from("memberships").select("price_paise, discount_paise, starts_on, ends_on").eq("id", m.membership_id!).single();
    if (s) credit = unusedValue(s, today());
  }
  const starts = !pt && !replacing && m.covered_until && m.covered_until >= today() ? addDays(m.covered_until, 1) : today();
  return <><h1>{pt ? "Add personal training" : replacing ? "Change plan" : "Renew plan"}</h1>
    <p><Link href={`/members/${id}`}>{m.name}</Link>{m.covered_until && (m.status === "expired" ? `, expired on ${date(m.covered_until)}` : `, on ${m.plan_name} until ${date(m.covered_until)}`)}</p>
    {plans.data?.length ? <div className="panel" style={{ maxWidth: 720 }}>
      {replacing && <p className="note">The new plan starts today. The unused part of the old plan is worth about {rupees(credit)}, filled in below as a discount. Change it if you agreed something else.</p>}
      <Form action={sellPlan} hidden={{ member: id, replace: replacing || "" }} button={pt ? "Add personal training" : replacing ? "Change plan" : "Renew plan"}>
        <SaleFields plans={plans.data as Plan[]} starts={starts} fixedStart={!!replacing} credit={credit} /></Form></div>
      : <p className="empty">{pt ? "You have no personal training packages yet." : "You have no plans on sale."} The owner can add one under <Link href="/plans">Plans</Link>.</p>}</>;
}
