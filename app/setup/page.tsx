import type { Metadata } from "next";
import { createGym, signOut } from "@/app/actions";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "Add your gym" };
export default function Setup() {
  return <main className="solo"><h1>Add your gym</h1>
    <div className="panel"><Form action={createGym} button="Open my gym" busy="Setting up">
      <label>Gym name<input name="name" maxLength={80} required /></label>
      <div className="grid2">
        <label>Gym phone<input name="phone" type="tel" required /></label>
        <label>City<input name="city" maxLength={80} /></label>
      </div>
      <label>Your name<input name="owner_name" maxLength={80} autoComplete="name" required /></label>
      <h2>What do you charge?</h2>
      <p className="soft">Leave out any plan you don’t sell. You can change prices and add personal training later.</p>
      <div className="grid2">
        {([["Monthly", 1], ["Quarterly", 3], ["Half-yearly", 6], ["Yearly", 12]] as const).map(([n, m]) =>
          <label key={m}>{n} (₹)<input name={`price_${m}`} inputMode="decimal" /></label>)}
      </div>
    </Form></div>
    <form action={signOut}><button className="plain">Sign out</button></form></main>;
}
