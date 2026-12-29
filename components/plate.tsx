import type { Status } from "@/lib/types";

/** Ring length shows how much of the last 30 days of a plan is left; a full ring means a month or more. */
export function Plate({ name, status, daysLeft, photo, size = 48 }: {
  name: string; status: Status; daysLeft: number | null; photo?: string | null; size?: number;
}) {
  const full = 2 * Math.PI * 44;
  const share = status === "active" || status === "expiring" ? Math.min(1, Math.max(0.06, ((daysLeft ?? 0) + 1) / 30)) : 1;
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase();
  return (
    <svg className={`plate s-${status}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <defs><clipPath id="plate-hub"><circle cx="50" cy="50" r="35" /></clipPath></defs>
      <circle cx="50" cy="50" r="44" fill="var(--w)" stroke="var(--line)" strokeWidth="11" />
      <circle cx="50" cy="50" r="44" fill="none" stroke="var(--s)" strokeWidth="11" transform="rotate(-90 50 50)"
        strokeDasharray={`${full * share} ${full}`} />
      {photo
        ? <image href={photo} x="15" y="15" width="70" height="70" preserveAspectRatio="xMidYMid slice" clipPath="url(#plate-hub)" />
        : <text x="50" y="52" textAnchor="middle" dominantBaseline="middle" fontSize="30">{initials}</text>}
    </svg>
  );
}
