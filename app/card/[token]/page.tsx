import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { PrintButton } from "@/components/print-button";
import { origin } from "@/lib/session";
import { supabase } from "@/lib/supabase";
export const metadata: Metadata = { title: "Member card" };
export default async function Card({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f-]{36}$/.test(token)) notFound();
  const { data } = await (await supabase()).rpc("public_card", { p_token: token });
  if (!data) notFound();
  const { gym, member } = data as { gym: string; member: string };
  const svg = await QRCode.toString(`${await origin()}/card/${token}`, { type: "svg", margin: 1, color: { dark: "#16243a", light: "#ffffff" } });
  return <main className="solo panel" style={{ textAlign: "center", padding: "1.6rem", marginTop: "6vh" }}>
    <h1>{member}</h1><p>{gym}</p>
    <div role="img" aria-label="Your check-in QR code" dangerouslySetInnerHTML={{ __html: svg }} />
    <p>Show this at the desk to check in.</p><PrintButton /></main>;
}
