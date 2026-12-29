import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/session";
export default async function Home() { redirect(homeFor((await getSession()).role)); }
