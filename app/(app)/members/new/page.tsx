import type { Metadata } from "next";
import { joinMember } from "@/app/actions";
import { Form } from "@/components/form";
import { HealthFields, PersonExtras } from "@/components/person-fields";
import { SaleFields } from "@/components/sale-fields";
import { today } from "@/lib/format";
import { requireRole } from "@/lib/session";
import type { Plan } from "@/lib/types";
export const metadata: Metadata = { title: "Add member" };
export default async function NewMember() {
  const { db, gym } = await requireRole("owner", "reception");
  const { data } = await db.from("plans").select().eq("gym_id", gym.id).eq("active", true).eq("kind", "membership").order("months").order("price_paise");
  return <><h1>Add member</h1>
    <div className="panel" style={{ maxWidth: 720 }}><Form action={joinMember} button="Add member" busy="Adding">
      <div className="grid2"><label>Full name<input name="name" maxLength={80} required autoFocus autoComplete="off" /></label>
        <label>Phone<input name="phone" type="tel" required autoComplete="off" /></label></div>
      <SaleFields plans={(data ?? []) as Plan[]} starts={today()} optional={!data?.length} firstTime />
      <details><summary>Birthday, emergency contact and health notes</summary><div className="stack"><PersonExtras /><HealthFields /></div></details>
    </Form></div></>;
}
