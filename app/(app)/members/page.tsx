import type { Metadata } from "next";
import Link from "next/link";
import { Plate } from "@/components/plate";
import { rupees, statusText } from "@/lib/format";
import { photoLinks } from "@/lib/photos";
import { getSession } from "@/lib/session";
import type { MemberRow } from "@/lib/types";
export const metadata: Metadata = { title: "Members" };
const PAGE = 50;
const filters: [string, string, string[]][] = [
  ["", "All", []], ["current", "Running", ["active", "expiring"]], ["expiring", "Ending soon", ["expiring"]],
  ["expired", "Expired", ["expired"]], ["frozen", "Frozen", ["frozen"]], ["none", "No plan", ["none", "upcoming"]],
];
export default async function Members({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const { db, gym, role } = await getSession();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim(), status = sp.status ?? "", page = Math.max(1, Number(sp.page) || 1);
  let query = db.rpc("member_overview", { p_gym: gym.id }, { count: "exact" });
  const states = filters.find((f) => f[0] === status)?.[2] ?? [];
  if (states.length) query = query.in("status", states);
  if (q) query = /^[\d\s+-]+$/.test(q) ? query.like("phone", `%${q.replace(/\D/g, "").slice(-10)}%`) : query.ilike("name", `%${q.replace(/[%_\\]/g, "\\$&")}%`);
  const { data, count, error } = await query.order("name").order("id").range((page - 1) * PAGE, page * PAGE - 1);
  if (error) throw error;
  const rows = data as MemberRow[];
  const photos = await photoLinks(rows.map((r) => r.photo_path));
  const link = (o: Record<string, string>) => "/members?" + new URLSearchParams(Object.entries({ q, status, ...o }).filter(([, v]) => v));
  return <>
    <div className="row spread"><h1>Members</h1>{role !== "trainer" && <Link className="btn" href="/members/new">Add member</Link>}</div>
    <form className="row" role="search"><input className="grow" name="q" type="search" defaultValue={q} aria-label="Name or phone number" placeholder="Name or phone number" />
      {status && <input type="hidden" name="status" value={status} />}<button className="plain">Search</button></form>
    <nav className="chips" aria-label="Status">{filters.map(([k, label]) => <Link key={k} href={link({ status: k })} aria-current={k === status ? "page" : undefined}>{label}</Link>)}</nav>
    {rows.length ? <ul className="list">{rows.map((m) => <li key={m.id}>
      <Plate name={m.name} status={m.status} daysLeft={m.days_left} photo={m.photo_path && photos[m.photo_path]} />
      <div className="grow"><Link className="name" href={`/members/${m.id}`}>{m.name}</Link><div className="small soft num">{m.phone}</div></div>
      <div style={{ textAlign: "right" }}><span className={`status s-${m.status}`}>{statusText(m)}</span>
        {(m.due_paise ?? 0) > 0 && <div className="num"><b>{rupees(m.due_paise!)}</b> due</div>}</div></li>)}</ul>
      : <p className="empty">{q || status ? "No members match. Try part of the name, or the last few digits of the phone number." : <>No members yet. {role !== "trainer" && <Link href="/members/new">Add the first one</Link>}</>}</p>}
    {(count ?? 0) > PAGE && <div className="row spread"><span className="soft">{(page - 1) * PAGE + 1} to {Math.min(page * PAGE, count!)} of {count}</span>
      <div className="row">{page > 1 && <Link className="btn plain" href={link({ page: String(page - 1) })}>Previous</Link>}{page * PAGE < count! && <Link className="btn plain" href={link({ page: String(page + 1) })}>Next</Link>}</div></div>}
  </>;
}
