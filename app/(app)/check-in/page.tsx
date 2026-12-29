import type { Metadata } from "next";
import { CheckInDesk } from "@/components/check-in";
import { getSession } from "@/lib/session";
export const metadata: Metadata = { title: "Check-in" };
export default async function CheckInPage() {
  const { role } = await getSession();
  return <><h1>Check-in</h1><CheckInDesk canSell={role !== "trainer"} /></>;
}
