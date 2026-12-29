import { expect, test } from "vitest";
import { gstSplit, rupees, toPaise, toPhone, unusedValue } from "../lib/format";

test("GST halves are equal and add back to the amount", () => {
  for (const rate of [5, 18]) for (const amount of [1, 99, 30000, 149999, 1200000]) {
    const { half, taxable } = gstSplit(amount, rate);
    expect(taxable + half * 2).toBe(amount);
    expect(Math.abs(half * 2 - taxable * rate / 100)).toBeLessThanOrEqual(1.5);
  }
  expect(gstSplit(118000, 18)).toEqual({ half: 9000, taxable: 100000 });
});
test("unused value follows the agreed price", () => {
  const s = { price_paise: 150000, discount_paise: 20000, starts_on: "2026-06-01", ends_on: "2026-06-30" };
  expect(unusedValue(s, "2026-06-01")).toBe(130000);
  expect(unusedValue(s, "2026-06-16")).toBe(65000);
});
test("phone numbers and amounts as people type them", () => {
  for (const p of ["9876543210", "+91 98765 43210", "09876543210", "98765-43210"]) expect(toPhone(p)).toBe("9876543210");
  for (const p of ["", "12345", "1234567890", "98765432101"]) expect(toPhone(p)).toBeNull();
  expect(toPhone("9198765432")).toBe("9198765432"); // starts with 91 but is a full number
  expect([toPaise("1,499.50"), toPaise(""), toPaise("₹ 1,00,000"), toPaise("-5"), toPaise("abc")]).toEqual([149950, 0, 10000000, null, null]);
  expect(rupees(10000000)).toBe("₹1,00,000");
});
