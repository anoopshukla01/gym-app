export type Role = "owner" | "reception" | "trainer";
export type Method = "cash" | "upi" | "card";
export type Status = "active" | "expiring" | "expired" | "frozen" | "upcoming" | "none";
export type ReminderKind = "expiring" | "expired" | "dues" | "birthday" | "missed";

export type Gym = {
  id: string; name: string; phone: string; address: string; city: string;
  gstin: string | null; gst_rate: number; upi_id: string | null; message_language: "en" | "hi";
};
export type Plan = {
  id: string; name: string; kind: "membership" | "pt"; months: number; sessions: number | null;
  price_paise: number; joining_fee_paise: number; active: boolean;
};
export type MemberRow = {
  id: string; name: string; phone: string; photo_path: string | null; dob: string | null; joined_on: string; card_token: string;
  membership_id: string | null; plan_name: string | null; starts_on: string | null; ends_on: string | null; covered_until: string | null;
  status: Status; days_left: number | null; due_paise: number | null; last_visit: string | null;
};
export type Payment = {
  id: string; member_id: string; membership_id: string; amount_paise: number; method: Method; reference: string;
  paid_on: string; receipt_no: string; public_token: string; created_by: string | null; created_at: string;
  removed_at: string | null; change_reason: string | null;
};
export type Membership = {
  id: string; member_id: string; plan_name: string; kind: "membership" | "pt"; sessions: number | null; starts_on: string; ends_on: string;
  total_paise: number; state: "active" | "replaced" | "transferred" | "cancelled"; created_at: string;
};
export type ReminderRow = {
  kind: ReminderKind; member_id: string; name: string; phone: string; plan_name: string | null; ends_on: string | null;
  days_left: number | null; due_paise: number; last_visit: string | null; last_sent: string | null; last_sent_by: string | null;
};
export type CheckInResult = MemberRow & { result: "in" | "already" | "blocked"; at: string | null };
