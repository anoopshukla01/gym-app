import { date, rupees } from "./format";
import type { Gym, ReminderRow } from "./types";

export const whatsapp = (phone: string, text: string) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;

type G = Pick<Gym, "name" | "upi_id" | "message_language">;

export function reminderText(r: ReminderRow, gym: G): string {
  const first = r.name.split(" ")[0];
  const hi = gym.message_language === "hi";
  const upi = gym.upi_id ? (hi ? ` UPI: ${gym.upi_id}` : ` You can pay by UPI to ${gym.upi_id}`) : "";
  const end = date(r.ends_on);
  const body = {
    expiring: hi
      ? `आपकी ${r.plan_name} मेंबरशिप ${end} को खत्म हो रही है। बिना रुकावट ट्रेनिंग जारी रखने के लिए समय पर रिन्यू करें।${upi}`
      : `your ${r.plan_name} membership ends on ${end}. Renew before then to keep training without a break.${upi}`,
    expired: hi
      ? `आपकी ${r.plan_name} मेंबरशिप ${end} को खत्म हो गई। रिन्यू करें और फिर से ट्रेनिंग शुरू करें।${upi}`
      : `your ${r.plan_name} membership ended on ${end}. Renew to start training again.${upi}`,
    dues: hi
      ? `आपकी जिम फीस के ${rupees(r.due_paise)} बाकी हैं। कृपया जल्द भुगतान करें।${upi}`
      : `${rupees(r.due_paise)} of your gym fees is still due. Please pay when you next visit.${upi}`,
    birthday: hi ? `जन्मदिन की हार्दिक शुभकामनाएं! आपका साल सेहत और ताकत से भरा रहे।` : `happy birthday! Have a strong and healthy year.`,
    missed: hi
      ? `कुछ दिनों से आप जिम नहीं आए। हम आपका इंतज़ार कर रहे हैं, जल्दी आइए!`
      : `we haven't seen you at the gym for a while. Come back this week, we miss you!`,
  }[r.kind];
  return `${hi ? "नमस्ते" : "Hi"} ${first}, ${body}\n\n${gym.name}`;
}

export function receiptText(p: { name: string; amount_paise: number; receipt_no: string; due_paise: number; url: string }, gym: G) {
  const first = p.name.split(" ")[0];
  return gym.message_language === "hi"
    ? `नमस्ते ${first}, आपके ${rupees(p.amount_paise)} मिल गए हैं। रसीद ${p.receipt_no}: ${p.url}${p.due_paise > 0 ? `\nबाकी: ${rupees(p.due_paise)}` : ""}\n\n${gym.name}`
    : `Hi ${first}, we received ${rupees(p.amount_paise)}. Receipt ${p.receipt_no}: ${p.url}${p.due_paise > 0 ? `\nStill due: ${rupees(p.due_paise)}` : ""}\n\n${gym.name}`;
}
