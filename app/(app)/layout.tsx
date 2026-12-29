import Link from "next/link";
import { switchGym } from "@/app/actions";
import { GymSwitcher, Nav } from "@/components/nav";
import { roleName } from "@/lib/format";
import { getSession } from "@/lib/session";
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  return <div className="app">
    <header className="rail">
      <div className="gym">{s.gyms.length > 1 ? <GymSwitcher gyms={s.gyms.map(({ id, name }) => ({ id, name }))} current={s.gym.id} action={switchGym} /> : s.gym.name}</div>
      <Nav role={s.role} />
      <div className="who"><Link href="/account">{s.name}<br /><span className="small">{roleName[s.role]}</span></Link></div>
    </header>
    <main>{children}</main></div>;
}
