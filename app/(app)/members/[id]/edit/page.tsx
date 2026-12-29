import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { saveMember } from "@/app/actions";
import { Form } from "@/components/form";
import { PersonExtras } from "@/components/person-fields";
import { requireRole } from "@/lib/session";
export const metadata: Metadata = { title: "Edit member" };
export default async function EditMember({ params }: { params: Promise<{ id: string }> }) {
  const { db, gym } = await requireRole("owner", "reception");
  const { id } = await params;
  const { data: m } = await db.from("members").select().eq("gym_id", gym.id).eq("id", id).is("archived_at", null).maybeSingle();
  if (!m) notFound();
  return <><h1>Edit {m.name}</h1><div className="panel" style={{ maxWidth: 720 }}><Form action={saveMember} hidden={{ member: id }} button="Save changes">
    <div className="grid2"><label>Full name<input name="name" maxLength={80} defaultValue={m.name} required /></label><label>Phone<input name="phone" type="tel" defaultValue={m.phone} required /></label></div>
    <PersonExtras p={m} /></Form></div></>;
}
