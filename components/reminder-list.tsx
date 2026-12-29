import Link from "next/link";
import { date, dateTime, dayOf, rupees, statusText, today } from "@/lib/format";
import { reminderText, whatsapp } from "@/lib/messages";
import type { Gym, ReminderRow } from "@/lib/types";
import { Plate } from "./plate";
import { RemindButton } from "./remind-button";

const statusOf = (r: ReminderRow) => ({ expiring: "expiring", expired: "expired", dues: "none", birthday: "none", missed: "none" } as const)[r.kind];
function detail(r: ReminderRow) {
  switch (r.kind) {
    case "expiring": case "expired": return `${statusText({ status: r.kind, days_left: r.days_left })}, ${r.plan_name}`;
    case "dues": return `${rupees(r.due_paise)} due`;
    case "birthday": return "Birthday today";
    case "missed": return r.last_visit ? `Last visit ${date(dayOf(r.last_visit))}` : "No visits yet";
  }
}
export function ReminderList({ rows, gym }: { rows: ReminderRow[]; gym: Gym }) {
  return <ul className="list">{rows.map((r) => {
    const sentToday = !!r.last_sent && dayOf(r.last_sent) === today();
    return <li key={r.kind + r.member_id}>
      <Plate name={r.name} status={statusOf(r)} daysLeft={r.days_left} />
      <div className="grow"><Link className="name" href={`/members/${r.member_id}`}>{r.name}</Link>
        <div>{detail(r)}</div>
        {r.last_sent && <div className="small soft">Opened by {r.last_sent_by ?? "staff"}, {dateTime(r.last_sent)}</div>}</div>
      <RemindButton href={whatsapp(r.phone, reminderText(r, gym))} member={r.member_id} kind={r.kind} again={sentToday} name={r.name} />
    </li>;
  })}</ul>;
}
