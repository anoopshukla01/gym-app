import { today } from "@/lib/format";
type Person = { dob: string | null; joined_on: string; emergency_name: string; emergency_phone: string | null };
export function PersonExtras({ p }: { p?: Person }) {
  return <>
    <div className="grid2"><label>Birthday<input name="dob" type="date" defaultValue={p?.dob ?? ""} max={today()} /></label>
      <label>Joined on<input name="joined" type="date" defaultValue={p?.joined_on ?? today()} max={today()} /></label></div>
    <div className="grid2"><label>Emergency contact<input name="emergency_name" maxLength={80} defaultValue={p?.emergency_name} /></label>
      <label>Their phone<input name="emergency_phone" type="tel" defaultValue={p?.emergency_phone ?? ""} /></label></div></>;
}
export function HealthFields({ notes }: { notes?: string }) {
  return <><label>Health notes or injuries<textarea name="health" maxLength={2000} defaultValue={notes} /></label>
    <label className="check"><input type="checkbox" name="health_consent" defaultChecked={!!notes} />The member agreed to the gym keeping these notes</label></>;
}
