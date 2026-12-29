import type { Metadata } from "next";
import Link from "next/link";
import { signUp } from "@/app/actions";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "Set up your gym" };
export default function SignUp() {
  return <main className="solo"><h1>Create the owner login</h1>
    <p className="soft">This login controls the gym, its prices and its staff. Next you add the gym itself.</p>
    <div className="panel"><Form action={signUp} button="Create login" busy="Creating">
      <label>Email<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password <span className="soft">at least 8 characters</span><input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
    </Form></div>
    <p>Already have a login? <Link href="/login">Sign in</Link></p></main>;
}
