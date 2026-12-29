import type { Metadata } from "next";
import Link from "next/link";
import { ReminderList } from "@/components/reminder-list";
import { rupees } from "@/lib/format";
import { requireRole } from "@/lib/session";
import type { ReminderRow } from "@/lib/types";
export const metadata: Metadata = { title: "Today" };

type Totals = Record<"today" | "cash" | "upi" | "card" | "month" | "due" | "due_members" | "members" | "frozen" | "expiring" | "joined_month" | "visits" | "let_in" | "changes_week", number>;
const people = (n: number) => (n === 1 ? "1 member" : `${n} members`);

export default async function Dashboard() {
  const { db, gym } = await requireRole("owner");
  const [totals, queue] = await Promise.all([
    db.rpc("dashboard", { p_gym: gym.id }),
    db.rpc("reminder_queue", { p_gym: gym.id }).in("kind", ["dues", "expiring"]),
  ]);
  if (totals.error) throw totals.error;
  if (queue.error) throw queue.error;
  const t = totals.data as Totals;
  const rows = queue.data as ReminderRow[];
  const dues = rows.filter((r) => r.kind === "dues").sort((a, b) => b.due_paise - a.due_paise);
  const expiring = rows.filter((r) => r.kind === "expiring").sort((a, b) => a.days_left! - b.days_left!);
  return <>
    <div className="row spread"><h1>Today</h1><Link className="btn" href="/members/new">Add member</Link></div>
    <section className="till">
      <div><p>Collected today</p><p className="big num">{rupees(t.today)}</p>
        <p className="row soft" style={{ columnGap: "1.2rem" }}><span>Cash <b className="num">{rupees(t.cash)}</b></span><span>UPI <b className="num">{rupees(t.upi)}</b></span><span>Card <b className="num">{rupees(t.card)}</b></span></p>
        <p className="soft">{rupees(t.month)} this month</p></div>
      <div><p>Pending dues</p><p className="big num">{rupees(t.due)}</p><p className="soft">{t.due_members ? `from ${people(t.due_members)}` : "Everyone has paid"}</p></div>
    </section>
    <section className="facts">
      <Link href="/members?status=current"><b className="num">{t.members}</b><span>With a running plan</span></Link>
      <div><b className="num">{t.visits}</b><span>Check-ins today</span></div>
      <div><b className="num">{t.joined_month}</b><span>Joined this month</span></div>
      <Link href="/members?status=frozen"><b className="num">{t.frozen}</b><span>Frozen</span></Link>
    </section>
    {t.changes_week > 0 && <p className="note warn">{t.changes_week === 1 ? "1 payment change" : `${t.changes_week} payment changes`} in the last 7 days. <Link href="/payments#changes">See who changed what</Link></p>}
    {t.let_in > 0 && <p className="note warn">{people(t.let_in)} let in today without a running plan.</p>}
    <div className="cols" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))" }}>
      <section className="stack"><h2>Collect these dues</h2>
        {dues.length ? <ReminderList rows={dues.slice(0, 6)} gym={gym} /> : <p className="empty">No dues are pending.</p>}
        {dues.length > 6 && <Link href="/reminders?kind=dues">See all {dues.length}</Link>}</section>
      <section className="stack"><h2>Ending within 7 days</h2>
        {expiring.length ? <ReminderList rows={expiring.slice(0, 6)} gym={gym} /> : <p className="empty">No plans end in the next 7 days.</p>}
        {expiring.length > 6 && <Link href="/reminders?kind=expiring">See all {expiring.length}</Link>}</section>
    </div></>;
}
