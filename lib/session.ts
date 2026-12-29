import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { supabase } from "./supabase";
import type { Gym, Role } from "./types";

export const GYM_COOKIE = "gym";

export const getSession = cache(async () => {
  const db = await supabase();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await db.from("staff").select("role, name, gyms(*)")
    .eq("user_id", user.id).eq("active", true).order("created_at");
  if (error) throw error;
  const jobs = data as unknown as { role: Role; name: string; gyms: Gym }[];
  if (!jobs.length) redirect("/setup");
  const wanted = (await cookies()).get(GYM_COOKIE)?.value;
  const job = jobs.find((j) => j.gyms.id === wanted) ?? jobs[0];
  return { db, userId: user.id, email: user.email ?? "", role: job.role, name: job.name, gym: job.gyms, gyms: jobs.map((j) => j.gyms) };
});

export const homeFor = (role: Role) => (role === "owner" ? "/dashboard" : "/check-in");

/** Keeps people off pages they can't use. The database enforces the same rules on the data. */
export async function requireRole(...roles: Role[]) {
  const s = await getSession();
  if (!roles.includes(s.role)) redirect(homeFor(s.role));
  return s;
}

export async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return process.env.APP_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
}
