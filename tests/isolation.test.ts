import { afterAll, beforeAll, expect, test } from "vitest";
import { admin, anon, db, join, newGym, ok, today, type Gym } from "./helpers";

let a: Gym, b: Gym, member: string, membership: string, payment: string;
let tables: string[];

beforeAll(async () => {
  [a, b] = await Promise.all([newGym(), newGym()]);
  const sale = await ok<any>(join(a.owner, a, { p_health: "Bad knee", p_health_consent: true, p_pay: 50000, p_method: "cash" }));
  ({ member_id: member, membership_id: membership, payment_id: payment } = sale);
  await ok(a.owner.c.rpc("edit_payment", { p_gym: a.gym, p_payment: payment, p_amount: 60000, p_method: "upi", p_reference: "", p_reason: "typo" }));
  await ok(a.owner.c.rpc("check_in", { p_gym: a.gym, p_member: member, p_method: "phone" }));
  await ok(a.owner.c.rpc("freeze_plan", { p_gym: a.gym, p_membership: membership }));
  await ok(a.owner.c.from("reminders").insert({ gym_id: a.gym, member_id: member, kind: "dues", sent_by: a.owner.id }));
  await ok(a.owner.c.storage.from("member-photos").upload(`${a.gym}/${member}/p.jpg`, new Blob(["x"], { type: "image/jpeg" })));
  tables = (await db.query("select tablename from pg_tables where schemaname = 'public'")).rows.map((r) => r.tablename);
});
afterAll(() => db.end());

const gymColumn = (t: string) => (t === "gyms" ? "id" : "gym_id");

test("every table has row-level security, a gym column, and test data in gym A", async () => {
  expect(tables.length).toBeGreaterThan(10);
  for (const t of tables) {
    const rls = await db.query("select relrowsecurity from pg_class where oid = ('public.' || $1)::regclass", [t]);
    expect(rls.rows[0].relrowsecurity, t).toBe(true);
    const rows = await db.query(`select 1 from public.${t} where ${gymColumn(t)} = $1`, [a.gym]);
    expect(rows.rowCount, `${t} has no gym A rows, so this file proves nothing about it`).toBeGreaterThan(0);
  }
});

test("another gym's owner and the public can read nothing from any table", async () => {
  for (const t of tables) {
    const other = await b.owner.c.from(t).select("*").eq(gymColumn(t), a.gym);
    expect(other.data ?? [], t).toEqual([]);
    const pub = await anon.from(t).select("*");
    expect(pub.data ?? [], t).toEqual([]);
  }
});

test("another gym's owner cannot update, insert or delete in any table", async () => {
  const snapshot = async () => {
    const out: Record<string, unknown> = {};
    for (const t of tables) out[t] = (await db.query(`select to_jsonb(x) r from public.${t} x where ${gymColumn(t)} = $1 order by 1`, [a.gym])).rows;
    return out;
  };
  const before = await snapshot();
  for (const t of tables) {
    const row = (await db.query(`select * from public.${t} where ${gymColumn(t)} = $1 limit 1`, [a.gym])).rows[0];
    await b.owner.c.from(t).delete().eq(gymColumn(t), a.gym);
    // One column at a time: a single column without a grant would otherwise mask the rest.
    for (const col of Object.keys(row)) await b.owner.c.from(t).update({ [col]: row[col] }).eq(gymColumn(t), a.gym);
    const { id: _id, ...copy } = row;
    await b.owner.c.from(t).insert(copy);
  }
  await b.owner.c.from("members").update({ name: "hacked" }).eq("id", member);
  await b.owner.c.from("gyms").update({ upi_id: "thief@upi" }).eq("id", a.gym);
  await b.owner.c.from("plans").insert({ gym_id: a.gym, name: "x", months: 1, price_paise: 0 });
  await b.owner.c.from("reminders").insert({ gym_id: a.gym, member_id: member, kind: "dues", sent_by: b.owner.id });
  expect(await snapshot()).toEqual(before);
});

// Builds a call to every function in the schema, so new functions are covered without editing this file.
async function functionCalls() {
  const fns = await db.query(`
    select p.proname, p.proargnames[1:p.pronargs] as names, array(select format_type(x, null) from unnest(p.proargtypes) x) as types
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'`);
  const known: Record<string, unknown> = {
    p_gym: a.gym, p_member: member, p_membership: membership, p_payment: payment, p_plan: a.monthly, p_to: member,
    p_user: a.owner.id, p_method: "cash", p_reason: "attack", p_active: false,
  };
  return fns.rows.map((f) => ({
    name: f.proname as string,
    args: Object.fromEntries((f.names as string[]).map((n, i) => [n, n in known ? known[n]
      : { bigint: 100, date: today(), boolean: true, uuid: null, jsonb: [], text: "9876543210" }[f.types[i] as string] ?? null])),
  }));
}

test("every function refuses another gym's owner, and the public", async () => {
  const calls = (await functionCalls()).filter((f) => "p_gym" in f.args);
  expect(calls.length).toBeGreaterThan(10);
  for (const f of calls) {
    const other = await b.owner.c.rpc(f.name, f.args);
    if (other.error) expect(other.error.code, `${f.name}: ${other.error.message}`).toBe("42501");
    else expect(other.data, f.name).toEqual([]);
    const pub = await anon.rpc(f.name, f.args);
    expect(pub.error?.code, f.name).toBe("42501");
  }
});

test("only known functions work without p_gym", async () => {
  const names = (await functionCalls()).filter((f) => !("p_gym" in f.args)).map((f) => f.name).sort();
  expect(names).toEqual(["create_gym", "public_card", "public_receipt"]);
});

test("naming your own gym with another gym's record finds nothing", async () => {
  const gym = b.gym;
  const calls: [string, object][] = [
    ["record_payment", { p_membership: membership, p_amount: 100, p_method: "cash" }],
    ["edit_payment", { p_payment: payment, p_amount: 100, p_method: "cash", p_reference: "", p_reason: "attack" }],
    ["remove_payment", { p_payment: payment, p_reason: "attack" }],
    ["check_in", { p_member: member, p_method: "phone" }],
    ["unfreeze_plan", { p_membership: membership }],
    ["freeze_plan", { p_membership: membership }],
    ["transfer_plan", { p_membership: membership, p_to: member }],
    ["cancel_plan", { p_membership: membership }],
    ["archive_member", { p_member: member }],
    ["set_staff_active", { p_user: a.owner.id, p_active: false }],
    ["save_health_notes", { p_member: member, p_notes: "attack", p_consent: true }],
    ["sell_plan", { p_member: member, p_plan: b.monthly, p_starts: today(), p_price: 1, p_joining: 0, p_discount: 0 }],
  ];
  for (const [name, args] of calls) {
    const r = await b.owner.c.rpc(name, { p_gym: gym, ...args });
    if (name === "save_health_notes" && !r.error) continue; // checked below: nothing may change
    expect(r.error, name).not.toBeNull();
  }
  // Deleting notes for a member of another gym is a silent no-op.
  await b.owner.c.rpc("save_health_notes", { p_gym: gym, p_member: member, p_notes: "", p_consent: true });
  const notes = await db.query("select notes from public.member_health where member_id = $1", [member]);
  expect(notes.rows[0].notes).toBe("Bad knee");
});

test("photos stay inside the gym", async () => {
  const path = `${a.gym}/${member}/p.jpg`;
  const bucket = b.owner.c.storage.from("member-photos");
  expect((await bucket.download(path)).error).not.toBeNull();
  expect((await bucket.createSignedUrl(path, 60)).error).not.toBeNull();
  expect((await bucket.list(`${a.gym}/${member}`)).data ?? []).toEqual([]);
  expect((await bucket.upload(`${a.gym}/${member}/q.jpg`, new Blob(["x"], { type: "image/jpeg" }))).error).not.toBeNull();
  await bucket.remove([path]);
  expect((await a.owner.c.storage.from("member-photos").download(path)).error).toBeNull();
});

test("a login that has been turned off sees nothing", async () => {
  const { addStaff } = await import("./helpers");
  const s = await addStaff(a.gym, "reception");
  expect((await ok<any[]>(s.c.from("members").select())).length).toBe(1);
  await ok(a.owner.c.rpc("set_staff_active", { p_gym: a.gym, p_user: s.id, p_active: false }));
  for (const t of tables) expect((await s.c.from(t).select()).data ?? [], t).toEqual([]);
  expect((await s.c.rpc("check_in", { p_gym: a.gym, p_member: member, p_method: "phone" })).error?.code).toBe("42501");
});

test("service key is needed to add staff rows", async () => {
  const r = await b.owner.c.from("staff").insert({ gym_id: a.gym, user_id: b.owner.id, name: "x", email: "x", role: "owner" });
  expect(r.error).not.toBeNull();
  expect((await admin.from("staff").select().eq("gym_id", a.gym).eq("user_id", b.owner.id)).data).toEqual([]);
});
