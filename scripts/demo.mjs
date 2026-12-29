// Fills a local Supabase with a sample gym. Refuses to run anywhere else.
import { createClient } from "@supabase/supabase-js";
process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error("Demo data is only for a local Supabase");
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, opts);
const db = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, opts);
const must = async (p) => { const { data, error } = await p; if (error) throw new Error(error.message); return data; };
const login = async (email) => (await must(admin.auth.admin.createUser({ email, password: "demo1234", email_confirm: true }))).user.id;
const day = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(Date.now() + n * 864e5);

await login("owner@demo.local");
await must(db.auth.signInWithPassword({ email: "owner@demo.local", password: "demo1234" }));
const gym = await must(db.rpc("create_gym", { p_name: "Loha Fitness", p_phone: "9820011223", p_city: "Pune", p_owner_name: "Meera Joshi",
  p_plans: [["Monthly", 1, 1500], ["Quarterly", 3, 4000], ["Half-yearly", 6, 7000], ["Yearly", 12, 12000]].map(([name, months, r]) => ({ name, months, price_paise: r * 100 })) }));
await must(db.from("gyms").update({ upi_id: "lohafitness@okaxis", address: "12 Baner Road" }).eq("id", gym));
await must(db.from("plans").insert({ gym_id: gym, name: "Personal training", kind: "pt", months: 1, sessions: 12, price_paise: 600000 }));
for (const [email, name, role] of [["desk@demo.local", "Imran Shaikh", "reception"], ["trainer@demo.local", "Dev Patil", "trainer"]])
  await must(admin.from("staff").insert({ gym_id: gym, user_id: await login(email), name, email, role }));
const plans = Object.fromEntries((await must(db.from("plans").select())).map((p) => [p.name, p]));

// name, plan, started days ago, paid (₹), how, checked in today, extras
const people = [
  ["Aarti Deshmukh", "Quarterly", 20, 4000, "upi", true], ["Rohan Kulkarni", "Monthly", 27, 1000, "cash", true], ["Farah Khan", "Yearly", 100, 8000, "card", true],
  ["Vikram Singh", "Monthly", 25, 1500, "upi", false], ["Sneha Nair", "Half-yearly", 60, 7000, "upi", true, { p_dob: `1996-${day(0).slice(5)}` }], ["Arjun Mehta", "Monthly", 36, 1500, "cash", false],
  ["Pooja Iyer", "Quarterly", 88, 2500, "upi", false], ["Kabir Gill", "Yearly", 12, 12000, "card", false, { p_health: "Old shoulder injury. No overhead press.", p_health_consent: true }],
  ["Neha Verma", "Monthly", 3, 0, null, true], ["Sameer Rao", "Monthly", 50, 1500, "cash", false], ["Divya Pillai", "Half-yearly", 5, 3500, "upi", true], ["Harsh Vora", "Quarterly", 40, 4000, "cash", false],
];
let n = 0;
for (const [name, plan, ago, paid, how, visit, extra] of people) {
  const p = plans[plan];
  const r = await must(db.rpc("join_member", { p_gym: gym, p_name: name, p_phone: `98765${String(43210 + n++ * 137)}`, p_dob: null, p_joined: day(-ago), p_emergency_name: "", p_emergency_phone: null,
    p_health: "", p_health_consent: false, p_plan: p.id, p_starts: day(-ago), p_price: p.price_paise, p_joining: 0, p_discount: 0, p_pay: paid * 100, p_method: how, p_reference: "", ...extra }));
  if (visit) await must(db.rpc("check_in", { p_gym: gym, p_member: r.member_id, p_method: "phone" }));
  if (name === "Harsh Vora") await must(db.rpc("freeze_plan", { p_gym: gym, p_membership: r.membership_id }));
}
console.log("Sample gym ready. Password for all logins: demo1234\n  owner@demo.local  desk@demo.local  trainer@demo.local");
