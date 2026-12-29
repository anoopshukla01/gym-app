"use client";
import { logReminder } from "@/app/actions";
import type { ReminderKind } from "@/lib/types";
/** Opens WhatsApp with the message written; the staff member presses send. */
export function RemindButton({ href, member, kind, again, name }: { href: string; member: string; kind: ReminderKind; again?: boolean; name: string }) {
  return <a className={`btn ${again ? "plain" : ""}`} href={href} target="_blank" rel="noopener noreferrer"
    aria-label={`WhatsApp ${name}`} onClick={() => { void logReminder(member, kind); }}>{again ? "Send again" : "WhatsApp"}</a>;
}
