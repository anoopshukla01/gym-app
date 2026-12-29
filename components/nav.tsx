"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/types";

const links: [string, string, Role[]][] = [
  ["/dashboard", "Today", ["owner"]],
  ["/check-in", "Check-in", ["owner", "reception", "trainer"]],
  ["/members", "Members", ["owner", "reception", "trainer"]],
  ["/reminders", "Reminders", ["owner", "reception"]],
  ["/payments", "Payments", ["owner", "reception"]],
  ["/plans", "Plans", ["owner"]],
  ["/staff", "Staff", ["owner"]],
  ["/settings", "Settings", ["owner"]],
];
export function Nav({ role }: { role: Role }) {
  const path = usePathname();
  return <nav aria-label="Main">{links.filter((l) => l[2].includes(role)).map(([href, text]) =>
    <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined}>{text}</Link>)}</nav>;
}
export function GymSwitcher({ gyms, current, action }: { gyms: { id: string; name: string }[]; current: string; action: (f: FormData) => void }) {
  return <form action={action}><select name="gym" aria-label="Gym" defaultValue={current} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
    {gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></form>;
}
