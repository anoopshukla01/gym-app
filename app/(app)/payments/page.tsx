import type { Metadata } from "next";
import Link from "next/link";
import { date, dateTime, methodName, rupees, time, today } from "@/lib/format";
import { requireRole } from "@/lib/session";
import type { Method, Payment } from "@/lib/types";
export const metadata: Metadata = { title: "Payments" };
type Change = { id: number; payment_id: string; action: "edited" | "removed"; old_row: Payment; new_row: Payment | null; reason: string | null; actor: string | null; at: string };
export default async function Payments({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { db, gym, role } = await requireRole("owner", "reception");
  const asked = (await searchParams).day ?? "";
  const day = /^\d{4}-\d\d-\d\d$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today();
  const [pays, staff, log] = await Promise.all([
    db.from("payments").select().eq("gym_id", gym.id).eq("paid_on", day).order("created_at", { ascending: false }),
    db.from("staff").select("user_id, name").eq("gym_id", gym.id),
    db.from("payment_log").select().eq("gym_id", gym.id).order("at", { ascending: false }).limit(50),
  ]);
  if (pays.error) throw pays.error;
  const rows = pays.data as Payment[], changes = (log.data ?? []) as Change[];
  const ids = [...new Set([...rows.map((r) => r.member_id), ...changes.map((c) => c.old_row.member_id)])];
  const { data: people } = ids.length ? await db.from("members").select("id, name").in("id", ids) : { data: [] };
  const name = Object.fromEntries((people ?? []).map((p) => [p.id, p.name]));
  const by = Object.fromEntries((staff.data ?? []).map((s) => [s.user_id, s.name]));
  const live = rows.filter((r) => !r.removed_at);
  const sum = (m?: Method) => live.filter((r) => !m || r.method === m).reduce((n, r) => n + r.amount_paise, 0);
  const what = (c: Change) => {
    if (c.action === "removed") return `Removed ${rupees(c.old_row.amount_paise)} ${methodName[c.old_row.method]}`;
    const n = c.new_row!, parts = [];
    if (n.amount_paise !== c.old_row.amount_paise) parts.push(`${rupees(c.old_row.amount_paise)} changed to ${rupees(n.amount_paise)}`);
    if (n.method !== c.old_row.method) parts.push(`${methodName[c.old_row.method]} changed to ${methodName[n.method]}`);
    return parts.join(", ") || "Transaction number changed";
  };
  return <>
    <div className="row spread"><h1>Payments</h1><form className="row"><input type="date" name="day" defaultValue={day} max={today()} aria-label="Day" style={{ width: "auto" }} /><button className="plain">Show day</button></form></div>
    <p><b className="num">{rupees(sum())}</b> on {date(day)}: cash {rupees(sum("cash"))}, UPI {rupees(sum("upi"))}, card {rupees(sum("card"))}</p>
    {rows.length ? <ul className="list">{rows.map((p) => <li key={p.id}>
      <div className="grow"><Link className="name" href={`/members/${p.member_id}`}>{name[p.member_id] ?? "Member"}</Link>
        <div className="small soft">{methodName[p.method]}, receipt {p.receipt_no}, taken by {by[p.created_by ?? ""] ?? "staff"} at {time(p.created_at)}</div></div>
      <b className={`num ${p.removed_at ? "struck" : ""}`}>{rupees(p.amount_paise)}</b>
      {p.removed_at ? <span className="soft">Removed</span> : <Link href={`/payments/${p.id}`}>Change</Link>}</li>)}</ul>
      : <p className="empty">No payments on this day. Record one from a member’s page.</p>}
    {role === "owner" && <section className="stack" id="changes"><h2>Changes to payments</h2>
      {changes.length ? <ul className="list">{changes.map((c) => <li key={c.id}><div className="grow"><b>{what(c)}</b><div>{name[c.old_row.member_id] ?? "Member"}, receipt {c.old_row.receipt_no}{c.reason && `. Reason: ${c.reason}`}</div>
        <div className="small soft">{by[c.actor ?? ""] ?? "Unknown"}, {dateTime(c.at)}</div></div></li>)}</ul>
        : <p className="empty">Nobody has edited or removed a payment. Every change shows up here with a name, time and reason.</p>}</section>}</>;
}
