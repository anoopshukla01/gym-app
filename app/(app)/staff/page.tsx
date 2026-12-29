import type { Metadata } from "next";
import { addStaff, resetStaffPassword, setStaffActive } from "@/app/actions";
import { Form } from "@/components/form";
import { roleName } from "@/lib/format";
import { requireRole } from "@/lib/session";
import type { Role } from "@/lib/types";
export const metadata: Metadata = { title: "Staff" };
export default async function Staff() {
  const { db, gym, userId } = await requireRole("owner");
  const { data, error } = await db.from("staff").select().eq("gym_id", gym.id).order("created_at");
  if (error) throw error;
  return <><h1>Staff</h1>
    <ul className="list">{data.map((s) => <li key={s.user_id}><div className="grow"><b className={s.active ? "" : "struck"}>{s.name}</b><div className="small soft">{roleName[s.role as Role]}, {s.email}{!s.active && ", login turned off"}</div>
      {s.active && s.role !== "owner" && <details><summary className="small">Set a new password</summary><Form action={resetStaffPassword} hidden={{ user: s.user_id }} button="Set password" look="plain"><label>New password<input name="password" type="text" minLength={8} required autoComplete="off" /></label></Form></details>}</div>
      {s.user_id !== userId && <Form action={setStaffActive} hidden={{ user: s.user_id, active: s.active ? "no" : "yes" }} button={s.active ? "Turn off login" : "Turn on login"} look="plain" />}</li>)}</ul>
    <div className="panel" style={{ maxWidth: 720 }}><h2>Add a staff login</h2>
      <Form key={data.length} action={addStaff} button="Add staff login" busy="Adding">
        <div className="grid2"><label>Name<input name="name" maxLength={80} required autoComplete="off" /></label>
          <label>Role<select name="role" defaultValue="reception"><option value="reception">Receptionist</option><option value="trainer">Trainer</option><option value="owner">Owner</option></select></label></div>
        <div className="grid2"><label>Email<input name="email" type="email" required autoComplete="off" /></label>
          <label>First password<input name="password" type="text" minLength={8} required autoComplete="off" /></label></div>
        <p className="soft">Receptionists handle members, payments and reminders. Trainers see members, visits and health notes, but no money. Give each person their own login so the payment log shows the right name.</p></Form></div></>;
}
