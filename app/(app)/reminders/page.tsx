import type { Metadata } from "next";
import Link from "next/link";
import { ReminderList } from "@/components/reminder-list";
import { dayOf, today } from "@/lib/format";
import { requireRole } from "@/lib/session";
import type { ReminderKind, ReminderRow } from "@/lib/types";
export const metadata: Metadata = { title: "Reminders" };
const kinds: [ReminderKind, string, string][] = [
  ["expiring", "Ending soon", "No plans end in the next 7 days."],
  ["dues", "Dues", "No dues are pending."],
  ["expired", "Expired", "No plans expired in the last 30 days."],
  ["missed", "Not visiting", "Everyone with a plan has visited in the last 10 days."],
  ["birthday", "Birthdays", "No birthdays today."],
];
export default async function Reminders({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { db, gym } = await requireRole("owner", "reception");
  const { data, error } = await db.rpc("reminder_queue", { p_gym: gym.id });
  if (error) throw error;
  const wanted = (await searchParams).kind;
  const [kind, , empty] = kinds.find((k) => k[0] === wanted) ?? kinds[0];
  const all = data as ReminderRow[];
  const sent = (r: ReminderRow) => (r.last_sent && dayOf(r.last_sent) === today() ? 1 : 0);
  const rows = all.filter((r) => r.kind === kind).sort((a, b) => sent(a) - sent(b)
    || (kind === "dues" ? b.due_paise - a.due_paise : kind === "expired" ? b.days_left! - a.days_left! : (a.days_left ?? 0) - (b.days_left ?? 0)));
  return <>
    <h1>Reminders</h1>
    <p>Each button opens WhatsApp on this device with the message written. Press send there.</p>
    <nav className="chips" aria-label="Reminder type">{kinds.map(([k, label]) =>
      <Link key={k} href={`/reminders?kind=${k}`} aria-current={k === kind ? "page" : undefined}>{label} <span className="num">{all.filter((r) => r.kind === k).length}</span></Link>)}</nav>
    {rows.length ? <ReminderList rows={rows} gym={gym} /> : <p className="empty">{empty}</p>}</>;
}
