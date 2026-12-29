"use client";
import { useState } from "react";
import { rupees, toPaise } from "@/lib/format";
import type { Plan } from "@/lib/types";
import { MethodPicker } from "./form";

const plain = (paise: number) => (paise ? String(paise / 100) : "");

/** Picking a plan fills in its price; staff can then change any figure, since most gyms negotiate. */
export function SaleFields({ plans, starts, fixedStart, optional, firstTime, credit = 0 }: {
  plans: Plan[]; starts: string; fixedStart?: boolean; optional?: boolean; firstTime?: boolean; credit?: number;
}) {
  const first = optional || !plans.length ? undefined : plans[0];
  const start = (p?: Plan) => ({
    price: plain(p?.price_paise ?? 0), joining: firstTime ? plain(p?.joining_fee_paise ?? 0) : "",
    discount: plain(Math.min(credit, p?.price_paise ?? 0)),
  });
  const [plan, setPlan] = useState(first?.id ?? "");
  const [v, setV] = useState(start(first));
  const [pay, setPay] = useState<string | null>(null);
  const total = (toPaise(v.price) ?? 0) + (toPaise(v.joining) ?? 0) - (toPaise(v.discount) ?? 0);
  const paying = pay ?? plain(Math.max(0, total));
  const due = total - (toPaise(paying) ?? 0);
  const field = (k: keyof typeof v) => ({ name: k, value: v[k], inputMode: "decimal" as const, placeholder: "0", onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }) });
  return (
    <>
      <div className="grid2">
        <label>Plan
          <select name="plan" value={plan} onChange={(e) => { setPlan(e.target.value); setV(start(plans.find((p) => p.id === e.target.value))); setPay(null); }}>
            {optional && <option value="">No plan yet</option>}
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name}, {rupees(p.price_paise)}</option>)}
          </select>
        </label>
        {plan && (fixedStart
          ? <div className="field"><span>Starts</span><input type="hidden" name="starts" value={starts} /><span className="soft">Today</span></div>
          : <label>Starts<input type="date" name="starts" defaultValue={starts} required /></label>)}
      </div>
      {plan && <>
        <div className="grid2">
          <label>Price (₹)<input {...field("price")} /></label>
          <label>Joining fee (₹)<input {...field("joining")} /></label>
          <label>Discount (₹)<input {...field("discount")} /></label>
        </div>
        <p className="total"><span>Total</span><b className="num">{rupees(Math.max(0, total))}</b></p>
        <div className="grid2">
          <label>Paid now (₹)<input name="pay" inputMode="decimal" placeholder="0" value={paying} onChange={(e) => setPay(e.target.value)} /></label>
          <MethodPicker />
        </div>
        {due > 0 && <p className="note warn">{rupees(due)} will stay due</p>}
      </>}
    </>
  );
}
