import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { editPayment, removePayment } from "@/app/actions";
import { Form, MethodPicker } from "@/components/form";
import { date, rupees } from "@/lib/format";
import { requireRole } from "@/lib/session";
export const metadata: Metadata = { title: "Change payment" };
export default async function ChangePayment({ params }: { params: Promise<{ id: string }> }) {
  const { db, gym } = await requireRole("owner", "reception");
  const { data: p } = await db.from("payments").select("*").eq("gym_id", gym.id).eq("id", (await params).id).is("removed_at", null).maybeSingle();
  if (!p) notFound();
  const { data: m } = await db.from("members").select("name").eq("id", p.member_id).single();
  const hidden = { payment: p.id, member: p.member_id };
  return <><h1>Change payment</h1>
    <p><Link href={`/members/${p.member_id}`}>{m?.name}</Link>, {rupees(p.amount_paise)} on {date(p.paid_on)}, receipt {p.receipt_no}</p>
    <p className="note warn" style={{ maxWidth: 720 }}>The owner sees every change, with your name and reason.</p>
    <div className="panel" style={{ maxWidth: 720 }}><h2>Correct it</h2><Form action={editPayment} hidden={hidden} button="Save correction">
      <div className="grid2"><label>Amount (₹)<input name="amount" inputMode="decimal" defaultValue={p.amount_paise / 100} required /></label><MethodPicker value={p.method} /></div>
      <label>Reason<input name="reason" minLength={3} maxLength={200} required /></label></Form></div>
    <div className="panel" style={{ maxWidth: 720 }}><h2>Remove it</h2><Form action={removePayment} hidden={hidden} button="Remove payment" busy="Removing" look="danger">
      <p>The amount becomes due again. The receipt is marked as cancelled.</p>
      <label>Reason<input name="reason" minLength={3} maxLength={200} required /></label></Form></div></>;
}
