import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import pg from "pg";

// These tests create logins and rows, so they only ever run against the local stack.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error("Tests only run against a local Supabase");
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

export const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, opts);
export const anon = createClient(url, key, opts);
export const db = new pg.Pool({
  connectionString: process.env.TEST_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
});

export type User = { id: string; c: SupabaseClient };

export async function newUser(): Promise<User> {
  const email = `${randomUUID()}@test.local`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: "password123", email_confirm: true });
  if (error) throw error;
  const c = createClient(url, key, opts);
  const signIn = await c.auth.signInWithPassword({ email, password: "password123" });
  if (signIn.error) throw signIn.error;
  return { id: data.user.id, c };
}

export async function ok<T = any>(p: PromiseLike<{ data: any; error: any }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${error.code}: ${error.message}`);
  return data;
}

export async function newGym() {
  const owner = await newUser();
  const gym = await ok<string>(owner.c.rpc("create_gym", {
    p_name: "Test Gym", p_phone: "9876543210", p_city: "Pune", p_owner_name: "Owner",
    p_plans: [{ name: "Monthly", months: 1, price_paise: 150000 }, { name: "Yearly", months: 12, price_paise: 1200000 }],
  }));
  const plans = await ok<any[]>(owner.c.from("plans").select().order("months"));
  return { owner, gym, monthly: plans[0].id as string, yearly: plans[1].id as string };
}
export type Gym = Awaited<ReturnType<typeof newGym>>;

export async function addStaff(gym: string, role: "reception" | "trainer") {
  const u = await newUser();
  await ok(admin.from("staff").insert({ gym_id: gym, user_id: u.id, name: role, email: "x@test.local", role }));
  return u;
}

export const today = (offset = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(Date.now() + offset * 86400000);

let n = 0;
export const phone = () => `98${String(Date.now() % 1e5).padStart(5, "0")}${String(n++).padStart(3, "0")}`;

export function join(u: User, g: Gym, over: Record<string, unknown> = {}) {
  return u.c.rpc("join_member", {
    p_gym: g.gym, p_name: "Ravi", p_phone: phone(), p_dob: null, p_joined: null, p_emergency_name: "", p_emergency_phone: "",
    p_health: "", p_health_consent: false, p_plan: g.monthly, p_starts: today(), p_price: 150000, p_joining: 0,
    p_discount: 0, p_pay: 0, p_method: null, p_reference: "", ...over,
  });
}
export const overview = async (u: User, g: Gym, id: string) =>
  ok<any>(u.c.rpc("member_overview", { p_gym: g.gym }).eq("id", id).single());
