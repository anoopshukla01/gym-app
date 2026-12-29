"use client";
import { startTransition, useActionState, useState } from "react";
import type { State } from "@/app/actions";

type Action = (s: State, f: FormData) => Promise<State>;

/** Shows errors beside the button and keeps what was typed when something is wrong. */
export function Form({ action, children, button, busy = "Saving", look, confirm, hidden = {}, className = "stack" }: {
  action: Action; children?: React.ReactNode; button: string; busy?: string; look?: "plain" | "danger";
  confirm?: string; hidden?: Record<string, string>; className?: string;
}) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form className={className} onSubmit={(e) => {
      e.preventDefault();
      if (confirm && !window.confirm(confirm)) return;
      const data = new FormData(e.currentTarget);
      startTransition(() => run(data));
    }}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      {state.error && <p className="note bad" role="alert">{state.error}</p>}
      {state.done && <p className="note" role="status">{state.done}</p>}
      <div><button className={look} disabled={pending}>{pending ? busy : button}</button></div>
    </form>
  );
}

export function MethodPicker({ value = "cash" }: { value?: string }) {
  const [m, set] = useState(value);
  return (
    <>
      <div className="field"><span>Paid by</span>
        <div className="segment" role="radiogroup" aria-label="Paid by">
          {[["cash", "Cash"], ["upi", "UPI"], ["card", "Card"]].map(([v, l]) => (
            <label key={v}><input type="radio" name="method" value={v} checked={m === v} onChange={() => set(v)} />{l}</label>
          ))}
        </div>
      </div>
      {m !== "cash" && <label>Transaction number <span className="soft">optional</span><input name="reference" maxLength={80} /></label>}
    </>
  );
}
