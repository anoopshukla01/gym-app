import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { date, gstSplit, rupees } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Method } from "@/lib/types";
export const metadata: Metadata = { title: "Receipt" };
type Receipt = { gym: string; address: string; city: string; gym_phone: string; gstin: string | null; gst_rate: number | null; receipt_no: string; paid_on: string; member: string; plan: string; starts_on: string; ends_on: string; amount_paise: number; method: Method; reference: string; due_paise: number; removed: boolean };
export default async function ReceiptPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f-]{36}$/.test(token)) notFound();
  const { data } = await (await supabase()).rpc("public_receipt", { p_token: token });
  if (!data) notFound();
  const r = data as Receipt;
  const { half, taxable } = gstSplit(r.amount_paise, Number(r.gst_rate));
  const rate = Number(r.gst_rate) / 2;
  return <main className="panel receipt">
    {r.removed && <p className="note bad"><b>This receipt was cancelled by the gym.</b></p>}
    <div><h1>{r.gym}</h1><p className="soft">{[r.address, r.city].filter(Boolean).join(", ")}{(r.address || r.city) && <br />}Phone {r.gym_phone}{r.gstin && <><br />GSTIN {r.gstin}</>}</p></div>
    <h2>{r.gstin ? "Tax invoice" : "Receipt"} {r.receipt_no}</h2>
    <table><tbody>
      <tr><th>Date</th><td>{date(r.paid_on)}</td></tr>
      <tr><th>Member</th><td>{r.member}</td></tr>
      <tr><th>Plan</th><td>{r.plan}<br /><span className="soft">{date(r.starts_on)} to {date(r.ends_on)}</span></td></tr>
      {r.gstin && <><tr><th>SAC</th><td className="num">999723</td></tr><tr><th>Taxable value</th><td className="num">{rupees(taxable)}</td></tr>
        <tr><th>CGST {rate}%</th><td className="num">{rupees(half)}</td></tr><tr><th>SGST {rate}%</th><td className="num">{rupees(half)}</td></tr></>}
      <tr className="sum"><th>Paid by {r.method === "upi" ? "UPI" : r.method}</th><td className="num">{rupees(r.amount_paise)}</td></tr>
      {r.reference && <tr><th>Transaction number</th><td>{r.reference}</td></tr>}
      {r.due_paise > 0 && !r.removed && <tr><th>Still due on this plan</th><td className="num">{rupees(r.due_paise)}</td></tr>}
    </tbody></table>
    <PrintButton /></main>;
}
