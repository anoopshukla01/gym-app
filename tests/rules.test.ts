import { afterAll, beforeAll, expect, test } from "vitest";
import { addStaff, anon, db, join, newGym, ok, overview, phone, today, type Gym, type User } from "./helpers";

let g: Gym, owner: User, desk: User, trainer: User;
beforeAll(async () => {
  g = await newGym();
  owner = g.owner;
  [desk, trainer] = await Promise.all([addStaff(g.gym, "reception"), addStaff(g.gym, "trainer")]);
});
afterAll(() => db.end());

const rpc = (u: User, fn: string, args: Record<string, unknown> = {}) => u.c.rpc(fn, { p_gym: g.gym, ...args });
const sell = (u: User, member: string, over: Record<string, unknown> = {}) =>
  rpc(u, "sell_plan", { p_member: member, p_plan: g.monthly, p_starts: today(), p_price: 150000, p_joining: 0, p_discount: 0, ...over });
const shift = (membership: string, days: number) =>
  db.query("update public.memberships set starts_on = starts_on + $2::int, ends_on = ends_on + $2::int where id = $1", [membership, days]);
const add = async (over: Record<string, unknown> = {}) => ok<any>(join(desk, g, over));

test("status follows the dates, including the last day", async () => {
  const m = await add();
  const status = async () => (await overview(desk, g, m.member_id)).status;
  expect(await status()).toBe("active");
  const { ends_on } = await overview(desk, g, m.member_id);
  const left = Math.round((Date.parse(ends_on) - Date.parse(today())) / 86400000);
  await shift(m.membership_id, -(left - 7)); expect(await status()).toBe("expiring");
  await shift(m.membership_id, -7); expect(await status()).toBe("expiring"); // ends today
  await shift(m.membership_id, -1); expect(await status()).toBe("expired");
  await shift(m.membership_id, 60); expect(await status()).toBe("upcoming");
  const none = await add({ p_plan: null });
  expect((await overview(desk, g, none.member_id)).status).toBe("none");
});

test("part payment, dues, and no overpaying", async () => {
  const m = await add({ p_joining: 50000, p_discount: 20000, p_pay: 100000, p_method: "upi" });
  expect((await overview(desk, g, m.member_id)).due_paise).toBe(80000);
  const over = await rpc(desk, "record_payment", { p_membership: m.membership_id, p_amount: 80001, p_method: "cash" });
  expect(over.error?.message).toContain("800.00");
  await ok(rpc(desk, "record_payment", { p_membership: m.membership_id, p_amount: 80000, p_method: "cash" }));
  expect((await overview(desk, g, m.member_id)).due_paise).toBe(0);
});

test("two payments sent together cannot both clear the same due", async () => {
  const m = await add();
  const pay = () => rpc(desk, "record_payment", { p_membership: m.membership_id, p_amount: 150000, p_method: "cash" });
  const results = await Promise.all([pay(), pay(), pay()]);
  expect(results.filter((r) => !r.error).length).toBe(1);
});

test("receipt numbers run in order without gaps", async () => {
  const members = await Promise.all(Array.from({ length: 6 }, () => add({ p_pay: 1000, p_method: "cash" })));
  await rpc(desk, "record_payment", { p_membership: members[0].membership_id, p_amount: 99999999, p_method: "cash" }); // fails
  const rows = await ok<any[]>(owner.c.from("payments").select("receipt_no").order("receipt_no"));
  const nos = rows.map((r) => Number(r.receipt_no.split("/")[1]));
  expect(nos).toEqual(nos.map((_, i) => i + 1));
  expect(rows[0].receipt_no).toMatch(/^\d\d-\d\d\/0001$/);
});

test("joining is all or nothing", async () => {
  const p = phone();
  const r = await join(desk, g, { p_phone: p, p_pay: 999999999, p_method: "cash" });
  expect(r.error).not.toBeNull();
  expect(await ok(owner.c.from("members").select().eq("phone", p))).toEqual([]);
});

test("same name and phone is refused, family sharing a phone is fine", async () => {
  const p = phone();
  await add({ p_phone: p });
  expect((await join(desk, g, { p_phone: p, p_name: "ravi " })).error?.message).toContain("already exists");
  await add({ p_phone: p, p_name: "Sita" });
});

test("renewal starts after the current plan and cannot overlap it", async () => {
  const m = await add();
  expect((await sell(desk, m.member_id)).error?.message).toContain("overlaps");
  const o = await overview(desk, g, m.member_id);
  const next = new Date(Date.parse(o.ends_on) + 86400000).toISOString().slice(0, 10);
  await ok(sell(desk, m.member_id, { p_starts: next }));
  const after = await overview(desk, g, m.member_id);
  expect(after.ends_on).toBe(o.ends_on);
  expect(after.covered_until > o.ends_on).toBe(true);
});

test("upgrade replaces today's plan and keeps its dues", async () => {
  const m = await add({ p_pay: 100000, p_method: "cash" });
  await ok(sell(desk, m.member_id, { p_plan: g.yearly, p_price: 1200000, p_discount: 140000, p_replace: m.membership_id }));
  const o = await overview(desk, g, m.member_id);
  expect(o.plan_name).toBe("Yearly");
  expect(o.due_paise).toBe(50000 + 1060000);
});

test("freezing gives back the days and moves later plans", async () => {
  const m = await add();
  const o = await overview(desk, g, m.member_id);
  const day = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
  const later = await ok<any>(sell(desk, m.member_id, { p_starts: day(o.ends_on, 1) }));
  await ok(rpc(desk, "freeze_plan", { p_membership: m.membership_id }));
  expect((await overview(desk, g, m.member_id)).status).toBe("frozen");
  expect((await rpc(desk, "freeze_plan", { p_membership: m.membership_id })).error).not.toBeNull();
  await db.query("update public.freezes set frozen_on = frozen_on - 5 where membership_id = $1", [m.membership_id]);
  expect(await ok(rpc(desk, "unfreeze_plan", { p_membership: m.membership_id }))).toBe(5);
  const rows = await ok<any[]>(desk.c.from("memberships").select().eq("member_id", m.member_id).order("starts_on"));
  expect(rows[0].ends_on).toBe(day(o.ends_on, 5));
  expect(rows[1].id).toBe(later.membership_id);
  expect(rows[1].starts_on).toBe(day(o.ends_on, 6));
});

test("transfer moves the days and leaves the dues behind", async () => {
  const from = await add(), to = await add({ p_plan: null }), busy = await add();
  expect((await rpc(desk, "transfer_plan", { p_membership: from.membership_id, p_to: busy.member_id })).error).not.toBeNull();
  const before = await overview(desk, g, from.member_id);
  await ok(rpc(desk, "transfer_plan", { p_membership: from.membership_id, p_to: to.member_id }));
  const [a, b] = [await overview(desk, g, from.member_id), await overview(desk, g, to.member_id)];
  expect([a.status, a.due_paise]).toEqual(["none", 150000]);
  expect([b.status, b.ends_on, b.due_paise]).toEqual(["active", before.ends_on, 0]);
});

test("every payment change needs a reason and is logged; the desk cannot read or alter the log", async () => {
  const m = await add({ p_pay: 100000, p_method: "cash" });
  const id = m.payment_id;
  const edit = { p_payment: id, p_amount: 50000, p_method: "cash", p_reference: "" };
  expect((await rpc(desk, "edit_payment", { ...edit, p_reason: "" })).error).not.toBeNull();
  expect((await desk.c.from("payments").update({ amount_paise: 1 }).eq("id", id)).error).not.toBeNull();
  expect((await desk.c.from("payments").delete().eq("id", id)).error).not.toBeNull();
  await ok(rpc(desk, "edit_payment", { ...edit, p_reason: "wrong amount" }));
  await ok(rpc(desk, "remove_payment", { p_payment: id, p_reason: "entered twice" }));
  expect((await rpc(desk, "remove_payment", { p_payment: id, p_reason: "again" })).error).not.toBeNull();
  expect((await overview(desk, g, m.member_id)).due_paise).toBe(150000);
  const log = await ok<any[]>(owner.c.from("payment_log").select().eq("payment_id", id).order("id"));
  expect(log.map((l) => [l.action, l.reason, l.actor])).toEqual([["edited", "wrong amount", desk.id], ["removed", "entered twice", desk.id]]);
  expect(log[0].old_row.amount_paise).toBe(100000);
  expect(await ok(desk.c.from("payment_log").select())).toEqual([]);
  await expect(db.query("delete from public.payment_log where payment_id = $1", [id])).rejects.toThrow("cannot be changed");
});

test("only the owner can backdate a payment", async () => {
  const m = await add();
  const args = { p_membership: m.membership_id, p_amount: 100, p_method: "cash", p_paid_on: today(-1) };
  expect((await rpc(desk, "record_payment", args)).error?.message).toContain("Only the owner");
  await ok(rpc(owner, "record_payment", args));
  expect((await rpc(owner, "record_payment", { ...args, p_paid_on: today(2) })).error).not.toBeNull();
});

test("check-in: once a day, stops expired members, allows an override", async () => {
  const m = await add();
  const go = (id: string, anyway = false) => ok<any>(rpc(desk, "check_in", { p_member: id, p_method: "phone", p_anyway: anyway }));
  expect(await go(m.member_id)).toMatchObject({ result: "in", due_paise: 150000 });
  expect((await go(m.member_id)).result).toBe("already");
  const x = await add();
  await shift(x.membership_id, -60);
  expect(await go(x.member_id)).toMatchObject({ result: "blocked", status: "expired" });
  expect((await go(x.member_id, true)).result).toBe("in");
  const row = await ok<any>(owner.c.from("attendance").select().eq("member_id", x.member_id).single());
  expect(row.let_in_anyway).toBe(true);
});

test("trainers see members but no money; the desk sees no health notes", async () => {
  const m = await add({ p_health: "Asthma", p_health_consent: true, p_pay: 1000, p_method: "cash" });
  expect((await overview(trainer, g, m.member_id)).due_paise).toBeNull();
  for (const t of ["payments", "memberships", "payment_log", "reminders"]) expect(await ok(trainer.c.from(t).select()), t).toEqual([]);
  expect(await ok(rpc(trainer, "reminder_queue"))).toEqual([]);
  expect((await ok<any>(rpc(trainer, "check_in", { p_member: m.member_id, p_method: "qr" }))).due_paise).toBeNull();
  expect(await ok(desk.c.from("member_health").select())).toEqual([]);
  expect((await ok<any[]>(trainer.c.from("member_health").select().eq("member_id", m.member_id)))[0].notes).toBe("Asthma");
  for (const u of [desk, trainer]) {
    expect((await rpc(u, "dashboard")).error?.code).toBe("42501");
    expect((await rpc(u, "archive_member", { p_member: m.member_id })).error?.code).toBe("42501");
    await u.c.from("plans").update({ price_paise: 1 }).eq("id", g.monthly);
    await u.c.from("gyms").update({ upi_id: "me@upi" }).eq("id", g.gym);
  }
  expect((await ok<any>(owner.c.from("plans").select().eq("id", g.monthly).single())).price_paise).toBe(150000);
  expect((await ok<any>(owner.c.from("gyms").select().single())).upi_id).toBeNull();
  expect((await join(desk, g, { p_health: "x" })).error?.message).toContain("Ask the member");
});

test("reminders list the right members", async () => {
  const birthday = await add({ p_dob: `1995-${today().slice(5) === "02-29" ? "03-01" : today().slice(5)}`, p_pay: 150000, p_method: "upi" });
  const missed = await add({ p_plan: g.yearly, p_starts: today(-15) });
  const expired = await add({ p_starts: today(-40) });
  const long = await add({ p_starts: today(-120), p_pay: 150000, p_method: "cash" });
  const q = await ok<any[]>(rpc(desk, "reminder_queue"));
  const kinds = (m: any) => q.filter((r) => r.member_id === m.member_id).map((r) => r.kind).sort();
  expect(kinds(birthday)).toEqual(["birthday"]);
  expect(kinds(missed)).toEqual(["dues", "missed"]);
  expect(kinds(expired)).toEqual(["dues", "expired"]);
  expect(kinds(long)).toEqual([]);
  await ok(desk.c.from("reminders").insert({ gym_id: g.gym, member_id: missed.member_id, kind: "dues", sent_by: desk.id }));
  const again = await ok<any[]>(rpc(desk, "reminder_queue"));
  expect(again.find((r) => r.member_id === missed.member_id && r.kind === "dues").last_sent_by).toBe("reception");
});

test("dashboard adds up on its own gym", async () => {
  const h = await newGym();
  const m = await ok<any>(join(h.owner, h, { p_pay: 100000, p_method: "cash" }));
  await ok(h.owner.c.rpc("record_payment", { p_gym: h.gym, p_membership: m.membership_id, p_amount: 20000, p_method: "upi" }));
  expect(await ok(h.owner.c.rpc("dashboard", { p_gym: h.gym }))).toMatchObject({
    today: 120000, cash: 100000, upi: 20000, card: 0, month: 120000, due: 30000, due_members: 1, members: 1, joined_month: 1, visits: 0, changes_week: 0,
  });
});

test("invoice keeps the GST details from the day it was made", async () => {
  const h = await newGym();
  await ok(h.owner.c.from("gyms").update({ gstin: "27ABCDE1234F1Z5" }).eq("id", h.gym));
  const m = await ok<any>(join(h.owner, h, { p_pay: 150000, p_method: "cash" }));
  await ok(h.owner.c.from("gyms").update({ gst_rate: 18, gstin: null }).eq("id", h.gym));
  const pay = await ok<any>(h.owner.c.from("payments").select().eq("id", m.payment_id).single());
  const r = await ok<any>(anon.rpc("public_receipt", { p_token: pay.public_token }));
  expect(r).toMatchObject({ gstin: "27ABCDE1234F1Z5", gst_rate: 5, due_paise: 0, removed: false });
  expect(await ok(anon.rpc("public_receipt", { p_token: pay.id }))).toBeNull();
});
