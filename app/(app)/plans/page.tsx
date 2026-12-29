import type { Metadata } from "next";
import { savePlan } from "@/app/actions";
import { Form } from "@/components/form";
import { rupees } from "@/lib/format";
import { requireRole } from "@/lib/session";
import type { Plan } from "@/lib/types";
export const metadata: Metadata = { title: "Plans" };
function Fields({ p, pt }: { p?: Plan; pt: boolean }) {
  return <><div className="grid2"><label>Name<input name="name" maxLength={60} defaultValue={p?.name} required /></label>
    <label>Months<input name="months" type="number" min={1} max={36} defaultValue={p?.months ?? 1} required /></label>
    {pt && <label>Sessions<input name="sessions" type="number" min={1} max={500} defaultValue={p?.sessions ?? 12} required /></label>}</div>
    <div className="grid2"><label>Price (₹)<input name="price" inputMode="decimal" defaultValue={p && p.price_paise / 100} required /></label>
      <label>Joining fee (₹)<input name="joining" inputMode="decimal" defaultValue={p ? p.joining_fee_paise / 100 : ""} /></label></div>
    {p && <label className="check"><input type="checkbox" name="active" defaultChecked={p.active} />On sale</label>}</>;
}
export default async function Plans() {
  const { db, gym } = await requireRole("owner");
  const { data, error } = await db.from("plans").select().eq("gym_id", gym.id).order("months").order("price_paise");
  if (error) throw error;
  const plans = data as Plan[];
  return <><h1>Plans</h1><p>New prices apply to the next sale. Members keep what they already bought.</p>
    {(["membership", "pt"] as const).map((kind) => <section key={kind} className="stack"><h2>{kind === "pt" ? "Personal training" : "Memberships"}</h2>
      <ul className="list">{plans.filter((p) => p.kind === kind).map((p) => <li key={p.id}><details className="grow"><summary><span className="row spread" style={{ display: "inline-flex", width: "calc(100% - 1.5rem)" }}>
        <span>{p.name}{!p.active && <span className="soft"> (not on sale)</span>}</span><span className="num">{rupees(p.price_paise)}</span></span></summary>
        <Form action={savePlan} hidden={{ id: p.id, kind }} button="Save plan"><Fields p={p} pt={kind === "pt"} /></Form></details></li>)}
        <li><details key={plans.length} className="grow"><summary>{kind === "pt" ? "Add a training package" : "Add a plan"}</summary><Form action={savePlan} hidden={{ kind }} button={kind === "pt" ? "Add package" : "Add plan"}><Fields pt={kind === "pt"} /></Form></details></li></ul></section>)}</>;
}
