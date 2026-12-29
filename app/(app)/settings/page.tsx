import type { Metadata } from "next";
import { saveGym } from "@/app/actions";
import { Form } from "@/components/form";
import { requireRole } from "@/lib/session";
export const metadata: Metadata = { title: "Settings" };
export default async function Settings() {
  const { gym } = await requireRole("owner");
  return <><h1>Settings</h1><div className="panel" style={{ maxWidth: 720 }}><Form action={saveGym} button="Save settings">
    <div className="grid2"><label>Gym name<input name="name" defaultValue={gym.name} maxLength={80} required /></label><label>Gym phone<input name="phone" type="tel" defaultValue={gym.phone} required /></label></div>
    <label>Address<input name="address" defaultValue={gym.address} maxLength={300} /></label>
    <div className="grid2"><label>City<input name="city" defaultValue={gym.city} maxLength={80} /></label>
      <label>WhatsApp message language<select name="message_language" defaultValue={gym.message_language}><option value="en">English</option><option value="hi">हिन्दी</option></select></label></div>
    <h2>Getting paid</h2>
    <label>UPI ID <span className="soft">added to renewal and dues messages. Money goes straight to you.</span><input name="upi_id" defaultValue={gym.upi_id ?? ""} placeholder="yourgym@bank" /></label>
    <h2>GST</h2>
    <p className="soft">Leave the GSTIN empty if the gym is not registered. With a GSTIN, new receipts become tax invoices and your prices count as including GST. Ask your accountant which rate applies.</p>
    <div className="grid2"><label>GSTIN<input name="gstin" defaultValue={gym.gstin ?? ""} maxLength={15} /></label>
      <label>GST rate<select name="gst_rate" defaultValue={String(Number(gym.gst_rate))}><option value="5">5%</option><option value="18">18%</option></select></label></div>
  </Form></div></>;
}
