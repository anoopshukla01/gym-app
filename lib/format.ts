import type { Method, Role, Status } from "./types";

const TZ = "Asia/Kolkata";

export const rupees = (paise: number) =>
  "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

/** "1,499.50" to 149950. Null when it isn't an amount. */
export function toPaise(v: FormDataEntryValue | string | null | undefined): number | null {
  const s = String(v ?? "").replace(/[₹,\s]/g, "");
  if (s === "") return 0;
  return /^\d{1,7}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
}

/** Accepts +91, 0 prefix, spaces and dashes. Null when it isn't an Indian mobile number. */
export function toPhone(v: FormDataEntryValue | string | null | undefined): string | null {
  const d = String(v ?? "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);

export const date = (d: string | null) =>
  d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }) : "";
export const time = (t: string) => new Date(t).toLocaleTimeString("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
export const dateTime = (t: string) =>
  new Date(t).toLocaleString("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const dayOf = (t: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(t));

const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);
export function statusText(m: { status: Status; days_left: number | null; starts_on?: string | null }) {
  const n = m.days_left ?? 0;
  switch (m.status) {
    case "active": return `${days(n)} left`;
    case "expiring": return n === 0 ? "Ends today" : `${days(n)} left`;
    case "expired": return n === -1 ? "Expired yesterday" : `Expired ${days(-n)} ago`;
    case "frozen": return `Frozen, ${days(n)} saved`;
    case "upcoming": return m.starts_on ? `Starts ${date(m.starts_on)}` : "Not started";
    case "none": return "No plan";
  }
}
export const methodName: Record<Method, string> = { cash: "Cash", upi: "UPI", card: "Card" };
export const roleName: Record<Role, string> = { owner: "Owner", reception: "Receptionist", trainer: "Trainer" };

/** Splits a price that already includes GST. CGST and SGST are always equal; the rounding goes to the taxable value. */
export function gstSplit(amount: number, rate: number) {
  const half = Math.round((amount * rate) / 2 / (100 + rate));
  return { half, taxable: amount - 2 * half };
}

/** What the unused days of a plan are worth, in whole rupees. Based on the price agreed after discount, without the joining fee. */
export function unusedValue(s: { price_paise: number; discount_paise: number; starts_on: string; ends_on: string }, day: string) {
  const span = (from: string) => (Date.parse(s.ends_on) - Date.parse(from)) / 86400000 + 1;
  return Math.round((Math.max(0, s.price_paise - s.discount_paise) * span(day)) / span(s.starts_on) / 100) * 100;
}
