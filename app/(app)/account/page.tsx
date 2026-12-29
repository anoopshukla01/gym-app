import type { Metadata } from "next";
import { changePassword, signOut } from "@/app/actions";
import { Form } from "@/components/form";
import { getSession } from "@/lib/session";
export const metadata: Metadata = { title: "Your login" };
export default async function Account() {
  const { name, email } = await getSession();
  return <><h1>{name}</h1><p>{email}</p><div className="panel" style={{ maxWidth: 460 }}><h2>Change password</h2><Form action={changePassword} button="Change password">
    <label>New password <span className="soft">at least 8 characters</span><input name="password" type="password" minLength={8} autoComplete="new-password" required /></label></Form></div>
    <form action={signOut}><button className="plain">Sign out</button></form></>;
}
