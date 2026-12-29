import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { archiveMember, planAction, recordPayment, saveHealth } from "@/app/actions";
import { Form, MethodPicker } from "@/components/form";
import { HealthFields } from "@/components/person-fields";
import { PhotoInput } from "@/components/photo-input";
import { Plate } from "@/components/plate";
import { date, dateTime, methodName, rupees, statusText, today } from "@/lib/format";
import { receiptText, whatsapp } from "@/lib/messages";
import { photoLinks } from "@/lib/photos";
import { getSession, origin } from "@/lib/session";
import type { MemberRow, Membership, Payment } from "@/lib/types";
export const metadata: Metadata = { title: "Member" };

export default async function Member({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string; new?: string }> }) {
  const { db, gym, role } = await getSession();
  const { id } = await params;
  const { paid, new: isNew } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [o, person, health, sold, pays, visits] = await Promise.all([
    db.rpc("member_overview", { p_gym: gym.id }).eq("id", id).maybeSingle(),
    db.from("members").select("emergency_name, emergency_phone").eq("id", id).maybeSingle(),
    db.from("member_health").select("notes").eq("member_id", id).maybeSingle(),
    db.from("memberships").select().eq("gym_id", gym.id).eq("member_id", id).order("starts_on", { ascending: false }).order("created_at", { ascending: false }),
    db.from("payments").select().eq("gym_id", gym.id).eq("member_id", id).order("created_at", { ascending: false }),
    db.from("attendance").select("at", { count: "exact" }).eq("member_id", id).order("at", { ascending: false }).limit(5),
  ]);
  if (o.error) throw o.error;
  if (!o.data) notFound();
  const m = o.data as MemberRow;
  const photo = m.photo_path ? (await photoLinks([m.photo_path]))[m.photo_path] : null;
  const plans = (sold.data ?? []) as Membership[], payments = (pays.data ?? []) as Payment[];
  const paidOn = (s: string) => payments.filter((p) => p.membership_id === s && !p.removed_at).reduce((n, p) => n + p.amount_paise, 0);
  const owing = plans.map((p) => ({ ...p, due: p.state === "cancelled" ? 0 : p.total_paise - paidOn(p.id) })).filter((p) => p.due > 0).reverse();
  const canSell = role !== "trainer";
  const running = m.status === "active" || m.status === "expiring";
  const justPaid = payments.find((p) => p.id === paid);
  const site = await origin();
  const receipt = (p: Payment) => whatsapp(m.phone, receiptText({ name: m.name, amount_paise: p.amount_paise, receipt_no: p.receipt_no, due_paise: m.due_paise ?? 0, url: `${site}/r/${p.public_token}` }, gym));
  const card = `${site}/card/${m.card_token}`;
  const hidden = { member: id, membership: m.membership_id ?? "" };
  const stateName = { active: "", replaced: "Upgraded", transferred: "Transferred", cancelled: "Cancelled" };

  return <>
    {(justPaid || isNew) && <div className="note row spread"><b>{justPaid ? `${rupees(justPaid.amount_paise)} received, receipt ${justPaid.receipt_no}` : `${m.name} is added`}</b>
      {justPaid && <a className="btn" href={receipt(justPaid)} target="_blank" rel="noopener noreferrer">Send receipt on WhatsApp</a>}</div>}
    <div className="row" style={{ gap: "1.2rem" }}>
      <Plate name={m.name} status={m.status} daysLeft={m.days_left} photo={photo} size={112} />
      <div className="grow"><h1>{m.name}</h1>
        <p><a className="num" href={`tel:+91${m.phone}`}>{m.phone}</a></p>
        <p><span className={`status s-${m.status}`}>{statusText(m)}</span></p></div>
      {canSell && <div className="row"><PhotoInput gym={gym.id} member={id} has={!!m.photo_path} /><Link className="btn plain" href={`/members/${id}/edit`}>Edit details</Link></div>}
    </div>
    <div className="cols">
      <div className="stack">
        <section className="panel">
          <h2>{m.plan_name ?? "No plan"}</h2>
          {m.starts_on && <p>{date(m.starts_on)} to {date(m.ends_on)}{m.covered_until !== m.ends_on && `, renewed until ${date(m.covered_until)}`}</p>}
          {canSell && <div className="row">
            {m.status !== "frozen" && <Link className="btn" href={`/members/${id}/plan`}>{plans.length ? "Renew" : "Sell a plan"}</Link>}
            {running && <Link className="btn plain" href={`/members/${id}/plan?change=1`}>Change plan</Link>}
            <Link className="btn plain" href={`/members/${id}/plan?pt=1`}>Add personal training</Link></div>}
          {canSell && running && <details><summary>Freeze or transfer</summary><div className="stack">
            <Form action={planAction} hidden={{ ...hidden, do: "freeze" }} button="Freeze from today" look="plain"><p>The remaining days are saved until you unfreeze the plan.</p></Form>
            <Form action={planAction} hidden={{ ...hidden, do: "transfer" }} button="Transfer remaining days" look="plain" confirm={`Move the rest of this plan away from ${m.name}?`}>
              <label>Phone number of the member who takes over<input name="to_phone" type="tel" required /></label></Form></div></details>}
          {canSell && m.status === "frozen" && <Form action={planAction} hidden={{ ...hidden, do: "unfreeze" }} button="Unfreeze today"><p>The end date moves forward by the days it was frozen.</p></Form>}
        </section>
        {canSell && owing.length > 0 && <section className="panel"><h2>{rupees(m.due_paise ?? 0)} due</h2>
          <Form key={payments.length} action={recordPayment} hidden={{ member: id }} button="Record payment">
            {owing.length > 1 ? <label>For<select name="membership">{owing.map((p) => <option key={p.id} value={p.id}>{p.plan_name} from {date(p.starts_on)}, {rupees(p.due)} due</option>)}</select></label>
              : <input type="hidden" name="membership" value={owing[0].id} />}
            <div className="grid2"><label>Amount (₹)<input name="amount" inputMode="decimal" defaultValue={owing[0].due / 100} required /></label><MethodPicker />
              {role === "owner" && <label>Received on<input name="paid_on" type="date" defaultValue={today()} max={today()} /></label>}</div>
          </Form></section>}
        {canSell && payments.length > 0 && <section className="stack"><h2>Payments</h2><ul className="list">{payments.map((p) => <li key={p.id}>
          <div className={`grow ${p.removed_at ? "struck" : ""}`}><b className="num">{rupees(p.amount_paise)}</b> {methodName[p.method]}<div className="small soft">{date(p.paid_on)}, receipt {p.receipt_no}</div></div>
          {p.removed_at ? <span className="soft">Removed</span> : <div className="row small"><a href={receipt(p)} target="_blank" rel="noopener noreferrer">WhatsApp</a><a href={`/r/${p.public_token}`} target="_blank">Receipt</a><Link href={`/payments/${p.id}`}>Change</Link></div>}</li>)}</ul></section>}
        {canSell && plans.length > 0 && <section className="stack"><h2>Plans bought</h2><ul className="list">{plans.map((p) => <li key={p.id}>
          <div className={`grow ${p.state === "cancelled" ? "struck" : ""}`}><b>{p.plan_name}</b>{p.sessions ? `, ${p.sessions} sessions` : ""}<div className="small soft">{date(p.starts_on)} to {date(p.ends_on)}</div></div>
          <span className="soft">{stateName[p.state]}</span><span className="num">{rupees(p.total_paise)}</span>
          {role === "owner" && p.state === "active" && paidOn(p.id) === 0 && <Form action={planAction} hidden={{ member: id, membership: p.id, do: "cancel" }} button="Cancel" busy="Cancelling" look="danger" confirm={`Cancel ${p.plan_name}? Use this for plans added by mistake.`} />}</li>)}</ul></section>}
      </div>
      <div className="stack">
        <section className="panel"><h2>Visits</h2>
          {visits.data?.length ? <><p>{visits.count} in total</p><ul className="soft">{visits.data.map((v) => <li key={v.at}>{dateTime(v.at)}</li>)}</ul></> : <p className="soft">No visits yet</p>}
          <div className="row"><a className="btn plain" href={`/card/${m.card_token}`} target="_blank">Open QR card</a>
            {canSell && <a className="btn plain" href={whatsapp(m.phone, gym.message_language === "hi" ? `${gym.name} में चेक-इन के लिए यह QR कार्ड दिखाएं: ${card}` : `Show this QR card to check in at ${gym.name}: ${card}`)} target="_blank" rel="noopener noreferrer">Send QR card</a>}</div></section>
        <section className="panel"><h2>Details</h2><p>Joined {date(m.joined_on)}</p>{m.dob && <p>Born {date(m.dob)}</p>}
          <p>{person.data?.emergency_name || person.data?.emergency_phone ? <>Emergency contact: {person.data.emergency_name} {person.data.emergency_phone && <a className="num" href={`tel:+91${person.data.emergency_phone}`}>{person.data.emergency_phone}</a>}</> : <span className="soft">No emergency contact</span>}</p></section>
        {role !== "reception" && <section className="panel"><h2>Health notes</h2>{health.data && <p style={{ whiteSpace: "pre-wrap" }}>{health.data.notes}</p>}
          <details><summary>{health.data ? "Edit notes" : "Add notes"}</summary><Form action={saveHealth} hidden={{ member: id }} button="Save health notes"><HealthFields notes={health.data?.notes} /></Form></details></section>}
        {role === "owner" && <details><summary>Remove this member</summary><Form action={archiveMember} hidden={{ member: id }} button="Remove member" busy="Removing" look="danger" confirm={`Remove ${m.name} from your lists?`}>
          <p>They leave every list and their dues stop counting. Past payments stay in your records.</p></Form></details>}
      </div>
    </div></>;
}
