import type { Metadata } from "next";
import Link from "next/link";
import { signIn } from "@/app/actions";
import { Form } from "@/components/form";
export const metadata: Metadata = { title: "Sign in" };
export default function Login() {
  return <main className="solo"><h1>Sign in to your gym</h1>
    <div className="panel"><Form action={signIn} button="Sign in" busy="Signing in">
      <label>Email<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
    </Form></div>
    <p>New here? <Link href="/signup">Set up your gym</Link>. Staff get their login from the gym owner.</p></main>;
}
