"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { toPaise, toPhone, today } from "@/lib/format";
import { getSession, GYM_COOKIE } from "@/lib/session";
import { adminClient, supabase } from "@/lib/supabase";
import type { CheckInResult, MemberRow, ReminderKind } from "@/lib/types";

export type State = { error?: string; done?: string };
type DbError = { code?: string; message: string } | null;

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const orNull = (f: FormData, k: string) => str(f, k) || null;

/** Our own database messages are written for staff. Anything else is logged and kept vague. */
function explain(e: NonNullable<DbError>): string {
  if (e.code === "P0001" || e.message === "Your login does not allow this") return e.message;
  if (e.code === "23505") return "A member with this name and phone number already exists";
  if (e.code === "23514") return "One of the values is not valid. Check the form and try again";
  console.error(e);
  return "That did not save. Check your connection and try again";
}

class FormError extends Error {}
const money = (f: FormData, k: string, label: string) => {
  const v = toPaise(f.get(k) as string);
  if (v === null) throw new FormError(`${label} should be an amount like 1500`);
  return v;
};
const phone = (f: FormData, k: string, label: string) => {
  const v = toPhone(f.get(k) as string);
  if (!v) throw new FormError(`${label} should be a 10-digit mobile number`);
  return v;
};
/** Runs a form handler, turning bad input into a message beside the form. */
async function form(run: () => Promise<State | void>): Promise<State> {
  try { return (await run()) ?? {}; }
  catch (e) { if (e instanceof FormError) return { error: e.message }; throw e; }
}

// ---------- signing in ----------

export async function signIn(_: State, f: FormData): Promise<State> {
  const db = await supabase();
  const { error } = await db.auth.signInWithPassword({ email: str(f, "email"), password: String(f.get("password")) });
  if (error) return { error: error.status === 400 ? "That email and password don't match" : "Could not sign in. Try again in a minute" };
  redirect("/");
}

export async function signUp(_: State, f: FormData): Promise<State> {
  const db = await supabase();
  const { data, error } = await db.auth.signUp({ email: str(f, "email"), password: String(f.get("password")) });
  if (error) return { error: error.code === "user_already_exists" ? "That email already has a login. Sign in instead" : error.message };
  if (!data.session) return { done: "Open the link we sent to your email, then sign in" };
  redirect("/setup");
}

export async function signOut() {
  await (await supabase()).auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function changePassword(_: State, f: FormData): Promise<State> {
  const { db } = await getSession();
  const { error } = await db.auth.updateUser({ password: String(f.get("password")) });
  return error ? { error: error.message } : { done: "Password changed" };
}

export async function switchGym(f: FormData) {
  (await cookies()).set(GYM_COOKIE, str(f, "gym"), { httpOnly: true, sameSite: "lax", maxAge: 31536000, path: "/" });
  redirect("/");
}

// ---------- gym, plans, staff ----------

export async function createGym(_: State, f: FormData): Promise<State> {
  return form(async () => {
    const db = await supabase();
    const plans = [["Monthly", 1], ["Quarterly", 3], ["Half-yearly", 6], ["Yearly", 12]]
      .map(([name, months]) => ({ name, months, price_paise: money(f, `price_${months}`, `${name} price`) }))
      .filter((p) => p.price_paise > 0);
    const { data, error } = await db.rpc("create_gym", {
      p_name: str(f, "name"), p_phone: phone(f, "phone", "Gym phone"), p_city: str(f, "city"),
      p_owner_name: str(f, "owner_name"), p_plans: plans,
    });
    if (error) return { error: explain(error) };
    (await cookies()).set(GYM_COOKIE, data as string, { httpOnly: true, sameSite: "lax", maxAge: 31536000, path: "/" });
    redirect("/dashboard");
  });
}

export async function saveGym(_: State, f: FormData): Promise<State> {
  return form(async () => {
    const { db, gym } = await getSession();
    const gstin = str(f, "gstin").toUpperCase() || null;
    if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(gstin)) return { error: "Check the GSTIN. It has 15 characters, like 27ABCDE1234F1Z5" };
    const upi = orNull(f, "upi_id");
    if (upi && !/^[\w.-]{2,}@[A-Za-z0-9.]{2,}$/.test(upi)) return { error: "Check the UPI ID. It looks like name@bank" };
    const { data, error } = await db.from("gyms").update({
      name: str(f, "name"), phone: phone(f, "phone", "Gym phone"), address: str(f, "address"), city: str(f, "city"),
      gstin, gst_rate: Number(str(f, "gst_rate") || 5), upi_id: upi, message_language: str(f, "message_language"),
    }).eq("id", gym.id).select("id");
    if (error) return { error: explain(error) };
    if (!data.length) return { error: "Only the owner can change these settings" };
    revalidatePath("/", "layout");
    return { done: "Settings saved" };
  });
}

export async function savePlan(_: State, f: FormData): Promise<State> {
  return form(async () => {
    const { db, gym } = await getSession();
    const id = str(f, "id"), kind = str(f, "kind");
    const values = {
      name: str(f, "name"), months: Number(str(f, "months")), sessions: kind === "pt" ? Number(str(f, "sessions")) || null : null,
      price_paise: money(f, "price", "Price"), joining_fee_paise: money(f, "joining", "Joining fee"),
    };
    const { data, error } = id
      ? await db.from("plans").update({ ...values, active: f.get("active") === "on" }).eq("id", id).eq("gym_id", gym.id).select("id")
      : await db.from("plans").insert({ ...values, kind, gym_id: gym.id }).select("id");
    if (error) return { error: explain(error) };
    if (!data.length) return { error: "Only the owner can change plans" };
    redirect("/plans");
  });
}

export async function addStaff(_: State, f: FormData): Promise<State> {
  const { role, gym } = await getSession();
  if (role !== "owner") return { error: "Only the owner can add staff" };
  const newRole = str(f, "role"), email = str(f, "email").toLowerCase(), name = str(f, "name");
  if (!["reception", "trainer", "owner"].includes(newRole) || !name) return { error: "Fill in the name and role" };
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.createUser({ email, password: String(f.get("password")), email_confirm: true });
  if (error) return { error: error.code === "email_exists" ? "That email already has a login. Use a different one" : error.message };
  const row = await admin.from("staff").insert({ gym_id: gym.id, user_id: data.user.id, name, email, role: newRole });
  if (row.error) {
    await admin.auth.admin.deleteUser(data.user.id);
    return { error: explain(row.error) };
  }
  revalidatePath("/staff");
  return { done: `${name} can now sign in with ${email}` };
}

export async function setStaffActive(_: State, f: FormData): Promise<State> {
  const { db, gym } = await getSession();
  const { error } = await db.rpc("set_staff_active", { p_gym: gym.id, p_user: str(f, "user"), p_active: str(f, "active") === "yes" });
  if (error) return { error: explain(error) };
  revalidatePath("/staff");
  return {};
}

export async function resetStaffPassword(_: State, f: FormData): Promise<State> {
  const { role, gym } = await getSession();
  if (role !== "owner") return { error: "Only the owner can do this" };
  const user = str(f, "user");
  const admin = adminClient();
  // Allowed only for a login that belongs to this gym alone; otherwise one gym could take over another's.
  const { data } = await admin.from("staff").select("gym_id, role").eq("user_id", user);
  if (data?.length !== 1 || data[0].gym_id !== gym.id || data[0].role === "owner") return { error: "This person has to change their own password" };
  const { error } = await admin.auth.admin.updateUserById(user, { password: String(f.get("password")) });
  return error ? { error: error.message } : { done: "New password set" };
}

// ---------- members ----------

function sale(f: FormData) {
  const pay = money(f, "pay", "Paid now");
  return {
    p_plan: orNull(f, "plan"), p_starts: orNull(f, "starts") ?? today(), p_price: money(f, "price", "Price"),
    p_joining: money(f, "joining", "Joining fee"), p_discount: money(f, "discount", "Discount"),
    p_pay: pay, p_method: pay > 0 ? orNull(f, "method") ?? "cash" : null, p_reference: str(f, "reference"),
  };
}

export async function joinMember(_: State, f: FormData): Promise<State> {
  return form(async () => {
    const { db, gym } = await getSession();
    const { data, error } = await db.rpc("join_member", {
      p_gym: gym.id, p_name: str(f, "name"), p_phone: phone(f, "phone", "Phone"), p_dob: orNull(f, "dob"), p_joined: orNull(f, "joined"),
      p_emergency_name: str(f, "emergency_name"),
      p_emergency_phone: str(f, "emergency_phone") ? phone(f, "emergency_phone", "Emergency phone") : null,
      p_health: str(f, "health"), p_health_consent: f.get("health_consent") === "on", ...sale(f),
    });
    if (error) return { error: explain(error) };
    const r = data as { member_id: string; payment_id?: string };
    redirect(`/members/${r.member_id}?new=1${r.payment_id ? `&paid=${r.payment_id}` : ""}`);
  });
}

export async function sellPlan(_: State, f: FormData): Promise<State> {
  return form(async () => {
    const { db, gym } = await getSession();
    const member = str(f, "member");
    const s = sale(f);
    if (!s.p_plan) return { error: "Choose a plan" };
    const { data, error } = await db.rpc("sell_plan", { p_gym: gym.id, p_member: member, ...s, p_replace: orNull(f, "replace") });
    if (error) return { error: explain(error) };
    const id = (data as { payment_id?: string }).payment_id;
    redirect(`/members/${member}${id ? `?paid=${id}` : ""}`);
  });
}

export async function saveMember(_: State, f: FormData): Promise<State> {
  return form(async () => {
    const { db, gym } = await getSession();
    const id = str(f, "member");
    const { data, error } = await db.from("members").update({
      name: str(f, "name"), phone: phone(f, "phone", "Phone"), dob: orNull(f, "dob"), joined_on: str(f, "joined") || today(),
      emergency_name: str(f, "emergency_name"),
      emergency_phone: str(f, "emergency_phone") ? phone(f, "emergency_phone", "Emergency phone") : null,
    }).eq("id", id).eq("gym_id", gym.id).select("id");
    if (error) return { error: explain(error) };
    if (!data.length) return { error: "Your login does not allow this" };
    redirect(`/members/${id}`);
  });
}

export async function saveHealth(_: State, f: FormData): Promise<State> {
  const { db, gym } = await getSession();
  const { error } = await db.rpc("save_health_notes", {
    p_gym: gym.id, p_member: str(f, "member"), p_notes: str(f, "health"), p_consent: f.get("health_consent") === "on",
  });
  if (error) return { error: explain(error) };
  revalidatePath(`/members/${str(f, "member")}`);
  return { done: "Health notes saved" };
}

export async function setPhoto(member: string, path: string): Promise<State> {
  const { db, gym } = await getSession();
  const { data: old } = await db.from("members").select("photo_path").eq("id", member).eq("gym_id", gym.id).single();
  const { error } = await db.from("members").update({ photo_path: path }).eq("id", member).eq("gym_id", gym.id);
  if (error) return { error: explain(error) };
  if (old?.photo_path) await db.storage.from("member-photos").remove([old.photo_path]);
  revalidatePath(`/members/${member}`);
  return {};
}

export async function archiveMember(_: State, f: FormData): Promise<State> {
  const { db, gym } = await getSession();
  const { error } = await db.rpc("archive_member", { p_gym: gym.id, p_member: str(f, "member") });
  if (error) return { error: explain(error) };
  redirect("/members");
}

/** Freeze, unfreeze, cancel and transfer all act on one plan and return to the member. */
export async function planAction(_: State, f: FormData): Promise<State> {
  const { db, gym } = await getSession();
  const member = str(f, "member");
  const fn = { freeze: "freeze_plan", unfreeze: "unfreeze_plan", cancel: "cancel_plan", transfer: "transfer_plan" }[str(f, "do")];
  if (!fn) return { error: "Choose an action" };
  const args: Record<string, unknown> = { p_gym: gym.id, p_membership: str(f, "membership") };
  if (fn === "transfer_plan") {
    const to = toPhone(f.get("to_phone") as string);
    if (!to) return { error: "Enter the other member's 10-digit phone number" };
    const { data } = await db.from("members").select("id").eq("gym_id", gym.id).eq("phone", to).is("archived_at", null).neq("id", member);
    if (!data?.length) return { error: "No other member has that number. Add them as a member first, without a plan" };
    if (data.length > 1) return { error: "Several members share that number. Give this person their own number first" };
    args.p_to = data[0].id;
  }
  const { error } = await db.rpc(fn, args);
  if (error) return { error: explain(error) };
  if (fn === "transfer_plan") redirect(`/members/${args.p_to}`);
  revalidatePath(`/members/${member}`);
  return {};
}

// ---------- payments ----------

export async function recordPayment(_: State, f: FormData): Promise<State> {
  return form(async () => {
    const { db, gym } = await getSession();
    const { data, error } = await db.rpc("record_payment", {
      p_gym: gym.id, p_membership: str(f, "membership"), p_amount: money(f, "amount", "Amount"),
      p_method: str(f, "method"), p_reference: str(f, "reference"), p_paid_on: orNull(f, "paid_on"),
    });
    if (error) return { error: explain(error) };
    redirect(`/members/${str(f, "member")}?paid=${data}`);
  });
}

export async function editPayment(_: State, f: FormData): Promise<State> {
  return form(async () => {
    const { db, gym } = await getSession();
    const { error } = await db.rpc("edit_payment", {
      p_gym: gym.id, p_payment: str(f, "payment"), p_amount: money(f, "amount", "Amount"),
      p_method: str(f, "method"), p_reference: str(f, "reference"), p_reason: str(f, "reason"),
    });
    if (error) return { error: explain(error) };
    redirect(`/members/${str(f, "member")}`);
  });
}

export async function removePayment(_: State, f: FormData): Promise<State> {
  const { db, gym } = await getSession();
  const { error } = await db.rpc("remove_payment", { p_gym: gym.id, p_payment: str(f, "payment"), p_reason: str(f, "reason") });
  if (error) return { error: explain(error) };
  redirect(`/members/${str(f, "member")}`);
}

// ---------- check-in and reminders ----------

export async function findMembers(query: string): Promise<MemberRow[]> {
  const { db, gym } = await getSession();
  const q = query.trim();
  if (q.length < 3) return [];
  const digits = q.replace(/\D/g, "");
  const rows = db.rpc("member_overview", { p_gym: gym.id }).order("name").limit(8);
  const { data } = await (/^[\d\s+-]+$/.test(q) ? rows.like("phone", `%${toPhone(digits) ?? digits}%`) : rows.ilike("name", `%${q.replace(/[%_\\]/g, "\\$&")}%`));
  return (data ?? []) as MemberRow[];
}

export async function checkIn(member: string, method: "qr" | "phone", anyway = false): Promise<{ ok?: CheckInResult; error?: string }> {
  const { db, gym } = await getSession();
  const { data, error } = await db.rpc("check_in", { p_gym: gym.id, p_member: member, p_method: method, p_anyway: anyway });
  return error ? { error: explain(error) } : { ok: data as CheckInResult };
}

export async function checkInCard(token: string): Promise<{ ok?: CheckInResult; error?: string }> {
  const { db, gym } = await getSession();
  if (!/^[0-9a-f-]{36}$/.test(token)) return { error: "That is not a member QR code" };
  const { data } = await db.from("members").select("id").eq("gym_id", gym.id).eq("card_token", token).is("archived_at", null).maybeSingle();
  return data ? checkIn(data.id, "qr") : { error: "This QR code is not for a member of this gym" };
}

export async function logReminder(member: string, kind: ReminderKind) {
  const { db, gym, userId } = await getSession();
  const { error } = await db.from("reminders").insert({ gym_id: gym.id, member_id: member, kind, sent_by: userId });
  if (error) console.error(error);
  revalidatePath("/reminders");
  revalidatePath("/dashboard");
}

