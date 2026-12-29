-- Tables. Every row belongs to one gym, and composite foreign keys (gym_id, ...)
-- make it impossible for a row in one gym to point at a row in another.
-- Money is stored in paise. Dates are Indian calendar dates.

create schema if not exists private;

create function private.today() returns date
language sql stable set search_path = '' as
$$ select (now() at time zone 'Asia/Kolkata')::date $$;

create table public.gyms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  address text not null default '' check (length(address) <= 300),
  city text not null default '' check (length(city) <= 80),
  gstin text check (gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$'),
  gst_rate numeric(4,2) not null default 5 check (gst_rate between 0 and 28),
  upi_id text check (upi_id ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.]{2,}$'),
  message_language text not null default 'en' check (message_language in ('en', 'hi')),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.staff (
  gym_id uuid not null references public.gyms (id),
  user_id uuid not null references auth.users (id),
  name text not null check (length(trim(name)) between 1 and 80),
  email text not null,
  role text not null check (role in ('owner', 'reception', 'trainer')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (gym_id, user_id)
);
create index on public.staff (user_id);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id),
  name text not null check (length(trim(name)) between 1 and 60),
  kind text not null default 'membership' check (kind in ('membership', 'pt')),
  months int not null check (months between 1 and 36),
  sessions int check (sessions between 1 and 500),
  price_paise bigint not null check (price_paise between 0 and 100000000),
  joining_fee_paise bigint not null default 0 check (joining_fee_paise between 0 and 100000000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (gym_id, id),
  check (kind = 'pt' or sessions is null)
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id),
  name text not null check (length(trim(name)) between 1 and 80),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  dob date check (dob > '1900-01-01'),
  emergency_name text not null default '' check (length(emergency_name) <= 80),
  emergency_phone text check (emergency_phone ~ '^[6-9][0-9]{9}$'),
  photo_path text,
  joined_on date not null default private.today(),
  card_token uuid not null unique default gen_random_uuid(),
  archived_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (gym_id, id),
  check (photo_path is null or photo_path like gym_id::text || '/' || id::text || '/%')
);
create index on public.members (gym_id, phone);
create unique index members_no_duplicates
  on public.members (gym_id, phone, lower(trim(name))) where archived_at is null;

-- Kept apart from members so the front desk can work without seeing health notes.
create table public.member_health (
  gym_id uuid not null,
  member_id uuid not null primary key,
  notes text not null check (length(notes) between 1 and 2000),
  consent_at timestamptz not null default now(),
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  foreign key (gym_id, member_id) references public.members (gym_id, id)
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id),
  member_id uuid not null,
  plan_id uuid not null,
  plan_name text not null,
  kind text not null check (kind in ('membership', 'pt')),
  sessions int,
  starts_on date not null,
  ends_on date not null,
  price_paise bigint not null check (price_paise between 0 and 100000000),
  joining_fee_paise bigint not null default 0 check (joining_fee_paise between 0 and 100000000),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  total_paise bigint not null generated always as (price_paise + joining_fee_paise - discount_paise) stored,
  -- active: counts towards access. replaced: upgraded. transferred: days moved to someone else.
  -- cancelled: entered by mistake, owes nothing.
  state text not null default 'active' check (state in ('active', 'replaced', 'transferred', 'cancelled')),
  source_id uuid,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (gym_id, id),
  unique (gym_id, member_id, id),
  foreign key (gym_id, member_id) references public.members (gym_id, id),
  foreign key (gym_id, plan_id) references public.plans (gym_id, id),
  foreign key (gym_id, source_id) references public.memberships (gym_id, id),
  check (ends_on >= starts_on),
  check (discount_paise <= price_paise + joining_fee_paise)
);
create index on public.memberships (gym_id, member_id);

create table public.freezes (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null,
  membership_id uuid not null,
  frozen_on date not null,
  resumed_on date,
  created_by uuid references auth.users (id),
  foreign key (gym_id, membership_id) references public.memberships (gym_id, id),
  check (resumed_on >= frozen_on)
);
create unique index one_open_freeze on public.freezes (membership_id) where resumed_on is null;

create table public.receipt_counters (
  gym_id uuid not null references public.gyms (id),
  fin_year text not null,
  last_no int not null,
  primary key (gym_id, fin_year)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id),
  member_id uuid not null,
  membership_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  method text not null check (method in ('cash', 'upi', 'card')),
  reference text not null default '' check (length(reference) <= 80),
  paid_on date not null,
  receipt_no text not null,
  -- GST details as they stood when the money was taken; later settings changes don't rewrite old invoices.
  gstin text,
  gst_rate numeric(4,2),
  public_token uuid not null unique default gen_random_uuid(),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  changed_by uuid references auth.users (id),
  change_reason text,
  unique (gym_id, receipt_no),
  foreign key (gym_id, member_id, membership_id) references public.memberships (gym_id, member_id, id)
);
create index on public.payments (membership_id);
create index on public.payments (gym_id, paid_on);

create table public.payment_log (
  id bigint generated always as identity primary key,
  gym_id uuid not null references public.gyms (id),
  payment_id uuid not null,
  action text not null check (action in ('edited', 'removed')),
  old_row jsonb not null,
  new_row jsonb,
  reason text,
  actor uuid,
  at timestamptz not null default now()
);
create index on public.payment_log (gym_id, at desc);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null,
  member_id uuid not null,
  day date not null default private.today(),
  at timestamptz not null default now(),
  method text not null check (method in ('qr', 'phone')),
  let_in_anyway boolean not null default false,
  created_by uuid references auth.users (id),
  foreign key (gym_id, member_id) references public.members (gym_id, id),
  unique (member_id, day)
);
create index on public.attendance (gym_id, day);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null,
  member_id uuid not null,
  kind text not null check (kind in ('expiring', 'expired', 'dues', 'birthday', 'missed')),
  sent_by uuid references auth.users (id),
  sent_at timestamptz not null default now(),
  foreign key (gym_id, member_id) references public.members (gym_id, id)
);
create index on public.reminders (member_id, kind, sent_at desc);

-- Any change to a payment is logged by the database itself, whatever code path made it.
create function private.log_payment_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.payment_log (gym_id, payment_id, action, old_row, new_row, reason, actor)
  values (old.gym_id, old.id,
    case when tg_op = 'DELETE' or (new.removed_at is not null and old.removed_at is null) then 'removed' else 'edited' end,
    to_jsonb(old), case when tg_op = 'UPDATE' then to_jsonb(new) end,
    case when tg_op = 'UPDATE' then new.change_reason end, auth.uid());
  return null;
end $$;
create trigger payments_log after update or delete on public.payments
for each row execute function private.log_payment_change();

create function private.refuse_change() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'The payment log cannot be changed'; end $$;
create trigger payment_log_fixed before update or delete on public.payment_log
for each row execute function private.refuse_change();
