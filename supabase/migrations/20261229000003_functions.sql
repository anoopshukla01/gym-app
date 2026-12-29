-- Everything that touches money, dates or attendance goes through these functions.
-- Each one checks the caller's role in that gym first. P0001 messages are shown to staff as they are.

-- ---------- gyms and staff ----------

create function public.create_gym(p_name text, p_phone text, p_city text, p_owner_name text, p_plans jsonb default '[]')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_gym uuid; v_plan jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from public.gyms where created_by = auth.uid()) >= 5 then
    raise exception 'You have reached the limit of 5 gyms on one login';
  end if;
  insert into public.gyms (name, phone, city, created_by)
  values (trim(p_name), p_phone, trim(p_city), auth.uid()) returning id into v_gym;
  insert into public.staff (gym_id, user_id, name, email, role)
  select v_gym, id, trim(p_owner_name), coalesce(email, ''), 'owner' from auth.users where id = auth.uid();
  for v_plan in select * from jsonb_array_elements(p_plans) loop
    insert into public.plans (gym_id, name, months, price_paise)
    values (v_gym, v_plan->>'name', (v_plan->>'months')::int, (v_plan->>'price_paise')::bigint);
  end loop;
  return v_gym;
end $$;

create function public.set_staff_active(p_gym uuid, p_user uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_gym, '{owner}');
  if p_user = auth.uid() then raise exception 'You cannot turn off your own login'; end if;
  update public.staff set active = p_active where gym_id = p_gym and user_id = p_user;
  if not found then raise exception 'Staff member not found'; end if;
end $$;

-- ---------- member status ----------

-- One row per member with everything the lists need. Trainers get null dues.
create function public.member_overview(p_gym uuid)
returns table (
  id uuid, name text, phone text, photo_path text, dob date, joined_on date, card_token uuid,
  membership_id uuid, plan_name text, starts_on date, ends_on date, covered_until date,
  status text, days_left int, due_paise bigint, last_visit timestamptz)
language sql stable security definer set search_path = '' as $$
  with t as (select private.today() as d, private.has_role(p_gym, '{owner,reception}') as money),
  dues as (
    select s.member_id, sum(s.total_paise - coalesce(p.paid, 0))::bigint as due
    from public.memberships s
    left join lateral (
      select sum(amount_paise) as paid from public.payments
      where membership_id = s.id and removed_at is null) p on true
    where s.gym_id = p_gym and s.state <> 'cancelled'
    group by s.member_id),
  cover as (
    select member_id, max(ends_on) as until from public.memberships
    where gym_id = p_gym and kind = 'membership' and state = 'active' group by member_id),
  visits as (
    select member_id, max(at) as last from public.attendance where gym_id = p_gym group by member_id)
  select m.id, m.name, m.phone, m.photo_path, m.dob, m.joined_on, m.card_token,
    c.id, c.plan_name, c.starts_on, c.ends_on, cover.until,
    case
      when c.frozen_on is not null then 'frozen'
      when c.id is null then 'none'
      when c.starts_on > t.d then 'upcoming'
      when c.ends_on < t.d then 'expired'
      when cover.until - t.d <= 7 then 'expiring'
      else 'active' end,
    case when c.frozen_on is not null then c.ends_on - c.frozen_on else cover.until - t.d end,
    case when t.money then coalesce(dues.due, 0) end,
    visits.last
  from t cross join public.members m
  -- The plan that matters now: a frozen one, else the one covering today, else the next one, else the last one.
  left join lateral (
    select s.*, f.frozen_on from public.memberships s
    left join public.freezes f on f.membership_id = s.id and f.resumed_on is null
    where s.gym_id = p_gym and s.member_id = m.id and s.kind = 'membership' and s.state = 'active'
    order by (f.frozen_on is not null) desc,
      (t.d between s.starts_on and s.ends_on) desc,
      (s.starts_on > t.d) desc,
      case when s.starts_on > t.d then s.starts_on - t.d else t.d - s.ends_on end
    limit 1) c on true
  left join cover on cover.member_id = m.id
  left join dues on dues.member_id = m.id
  left join visits on visits.member_id = m.id
  where m.gym_id = p_gym and m.archived_at is null
    and private.has_role(p_gym, '{owner,reception,trainer}')
$$;

-- ---------- selling plans ----------

create function private.next_receipt_no(p_gym uuid, p_day date) returns text
language plpgsql security definer set search_path = '' as $$
declare v_year int := extract(year from p_day - interval '3 months'); v_fy text; v_no int;
begin
  v_fy := to_char(v_year % 100, 'FM00') || '-' || to_char((v_year + 1) % 100, 'FM00');
  insert into public.receipt_counters as c values (p_gym, v_fy, 1)
  on conflict (gym_id, fin_year) do update set last_no = c.last_no + 1 returning last_no into v_no;
  return v_fy || '/' || lpad(v_no::text, greatest(4, length(v_no::text)), '0');
end $$;

create function public.record_payment(
  p_gym uuid, p_membership uuid, p_amount bigint, p_method text,
  p_reference text default '', p_paid_on date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare s public.memberships; g public.gyms; v_due bigint; v_id uuid; v_day date := coalesce(p_paid_on, private.today());
begin
  perform private.require_role(p_gym, '{owner,reception}');
  select * into s from public.memberships where id = p_membership and gym_id = p_gym for update;
  if not found or s.state = 'cancelled' then raise exception 'That plan was not found'; end if;
  if v_day > private.today() then raise exception 'The payment date cannot be in the future'; end if;
  if v_day < private.today() and not private.has_role(p_gym, '{owner}') then
    raise exception 'Only the owner can enter a payment for an earlier date';
  end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter an amount above zero'; end if;
  select s.total_paise - coalesce(sum(amount_paise), 0) into v_due
  from public.payments where membership_id = s.id and removed_at is null;
  if p_amount > v_due then
    raise exception 'That is more than the ₹% due on this plan', to_char(v_due / 100.0, 'FM99999990.00');
  end if;
  select * into g from public.gyms where id = p_gym;
  -- Numbered by the day it is entered, so invoice numbers always run in order.
  insert into public.payments (gym_id, member_id, membership_id, amount_paise, method, reference, paid_on,
    receipt_no, gstin, gst_rate, created_by)
  values (p_gym, s.member_id, s.id, p_amount, p_method, trim(coalesce(p_reference, '')), v_day,
    private.next_receipt_no(p_gym, private.today()), g.gstin, case when g.gstin is not null then g.gst_rate end, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function public.sell_plan(
  p_gym uuid, p_member uuid, p_plan uuid, p_starts date,
  p_price bigint, p_joining bigint, p_discount bigint,
  p_pay bigint default 0, p_method text default null, p_reference text default '',
  p_replace uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pl public.plans; old public.memberships; clash date; v_ends date; v_id uuid; v_payment uuid;
begin
  perform private.require_role(p_gym, '{owner,reception}');
  -- Lock the member so two sales at once cannot both pass the overlap check.
  perform 1 from public.members where id = p_member and gym_id = p_gym and archived_at is null for update;
  if not found then raise exception 'Member not found'; end if;
  select * into pl from public.plans where id = p_plan and gym_id = p_gym and active;
  if not found then raise exception 'Choose a plan'; end if;
  if p_starts is null then raise exception 'Choose a start date'; end if;
  if p_price is null or p_price < 0 or coalesce(p_joining, 0) < 0 or coalesce(p_discount, 0) < 0 then
    raise exception 'Prices cannot be negative';
  end if;
  if coalesce(p_discount, 0) > p_price + coalesce(p_joining, 0) then
    raise exception 'The discount is more than the price';
  end if;
  if exists (select 1 from public.freezes f join public.memberships s on s.id = f.membership_id
             where s.member_id = p_member and f.resumed_on is null) and pl.kind = 'membership' then
    raise exception 'This membership is frozen. Unfreeze it first';
  end if;
  if p_replace is not null then
    select * into old from public.memberships
    where id = p_replace and gym_id = p_gym and member_id = p_member and state = 'active'
      and kind = 'membership' and private.today() between starts_on and ends_on;
    if not found or pl.kind <> 'membership' then raise exception 'Only the plan running today can be changed'; end if;
    if p_starts <> private.today() then raise exception 'A plan change starts today'; end if;
    update public.memberships set state = 'replaced' where id = old.id;
  end if;
  v_ends := (p_starts + make_interval(months => pl.months))::date - 1;
  if pl.kind = 'membership' then
    select max(ends_on) into clash from public.memberships
    where member_id = p_member and kind = 'membership' and state = 'active'
      and starts_on <= v_ends and ends_on >= p_starts;
    if clash is not null then
      raise exception 'This overlaps a plan that runs until %. Start it after that date', to_char(clash, 'FMDD Mon YYYY');
    end if;
  end if;
  insert into public.memberships (gym_id, member_id, plan_id, plan_name, kind, sessions, starts_on, ends_on,
    price_paise, joining_fee_paise, discount_paise, source_id, created_by)
  values (p_gym, p_member, pl.id, pl.name, pl.kind, pl.sessions, p_starts, v_ends,
    p_price, coalesce(p_joining, 0), coalesce(p_discount, 0), p_replace, auth.uid())
  returning id into v_id;
  if coalesce(p_pay, 0) <> 0 then
    v_payment := public.record_payment(p_gym, v_id, p_pay, p_method, p_reference);
  end if;
  return jsonb_build_object('membership_id', v_id, 'payment_id', v_payment);
end $$;

-- New member, first plan and first payment in one step: all saved, or none.
create function public.join_member(
  p_gym uuid, p_name text, p_phone text, p_dob date, p_joined date,
  p_emergency_name text, p_emergency_phone text, p_health text, p_health_consent boolean,
  p_plan uuid, p_starts date, p_price bigint, p_joining bigint, p_discount bigint,
  p_pay bigint, p_method text, p_reference text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_member uuid; v_sale jsonb := '{}';
begin
  perform private.require_role(p_gym, '{owner,reception}');
  begin
    insert into public.members (gym_id, name, phone, dob, joined_on, emergency_name, emergency_phone, created_by)
    values (p_gym, trim(p_name), p_phone, p_dob, coalesce(p_joined, private.today()),
      trim(coalesce(p_emergency_name, '')), nullif(p_emergency_phone, ''), auth.uid())
    returning id into v_member;
  exception when unique_violation then
    raise exception 'A member with this name and phone number already exists';
  end;
  if length(trim(coalesce(p_health, ''))) > 0 then
    if not coalesce(p_health_consent, false) then
      raise exception 'Ask the member before saving health notes, then tick the box';
    end if;
    insert into public.member_health (gym_id, member_id, notes, updated_by)
    values (p_gym, v_member, trim(p_health), auth.uid());
  end if;
  if p_plan is not null then
    v_sale := public.sell_plan(p_gym, v_member, p_plan, p_starts, p_price, p_joining, p_discount, p_pay, p_method, p_reference);
  end if;
  return v_sale || jsonb_build_object('member_id', v_member);
end $$;

create function public.save_health_notes(p_gym uuid, p_member uuid, p_notes text, p_consent boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_gym, '{owner,trainer}');
  if length(trim(coalesce(p_notes, ''))) = 0 then
    delete from public.member_health where gym_id = p_gym and member_id = p_member;
    return;
  end if;
  if not coalesce(p_consent, false) then
    raise exception 'Ask the member before saving health notes, then tick the box';
  end if;
  insert into public.member_health (gym_id, member_id, notes, updated_by)
  values (p_gym, p_member, trim(p_notes), auth.uid())
  on conflict (member_id) do update set notes = excluded.notes, updated_by = excluded.updated_by,
    updated_at = now(), consent_at = now()
  where public.member_health.gym_id = p_gym;
end $$;

create function public.archive_member(p_gym uuid, p_member uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_gym, '{owner}');
  update public.members set archived_at = now() where id = p_member and gym_id = p_gym and archived_at is null;
  if not found then raise exception 'Member not found'; end if;
end $$;

-- ---------- freeze, transfer, cancel ----------

create function public.freeze_plan(p_gym uuid, p_membership uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.memberships;
begin
  perform private.require_role(p_gym, '{owner,reception}');
  select * into s from public.memberships where id = p_membership and gym_id = p_gym for update;
  if not found or s.state <> 'active' or s.kind <> 'membership'
     or private.today() not between s.starts_on and s.ends_on then
    raise exception 'Only the plan running today can be frozen';
  end if;
  if exists (select 1 from public.freezes where membership_id = s.id and resumed_on is null) then
    raise exception 'This plan is already frozen';
  end if;
  insert into public.freezes (gym_id, membership_id, frozen_on, created_by)
  values (p_gym, s.id, private.today(), auth.uid());
end $$;

-- Gives back the frozen days, and pushes any plan already bought for later by the same number.
create function public.unfreeze_plan(p_gym uuid, p_membership uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare f public.freezes; s public.memberships; v_days int;
begin
  perform private.require_role(p_gym, '{owner,reception}');
  select * into s from public.memberships where id = p_membership and gym_id = p_gym for update;
  select * into f from public.freezes
  where membership_id = p_membership and gym_id = p_gym and resumed_on is null for update;
  if not found then raise exception 'This plan is not frozen'; end if;
  v_days := private.today() - f.frozen_on;
  update public.freezes set resumed_on = private.today() where id = f.id;
  update public.memberships set starts_on = starts_on + v_days, ends_on = ends_on + v_days
  where gym_id = p_gym and member_id = s.member_id and kind = 'membership' and state = 'active' and starts_on > s.ends_on;
  update public.memberships set ends_on = ends_on + v_days where id = s.id;
  return v_days;
end $$;

create function public.transfer_plan(p_gym uuid, p_membership uuid, p_to uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.memberships;
begin
  perform private.require_role(p_gym, '{owner,reception}');
  select * into s from public.memberships where id = p_membership and gym_id = p_gym for update;
  if not found or s.state <> 'active' or s.kind <> 'membership'
     or private.today() not between s.starts_on and s.ends_on then
    raise exception 'Only the plan running today can be transferred';
  end if;
  if exists (select 1 from public.freezes where membership_id = s.id and resumed_on is null) then
    raise exception 'This plan is frozen. Unfreeze it first';
  end if;
  if p_to = s.member_id then raise exception 'Choose a different member'; end if;
  perform 1 from public.members where id = p_to and gym_id = p_gym and archived_at is null for update;
  if not found then raise exception 'Member not found'; end if;
  if exists (select 1 from public.memberships where member_id = p_to and kind = 'membership' and state = 'active'
             and starts_on <= s.ends_on and ends_on >= private.today()) then
    raise exception 'That member already has a plan for these dates';
  end if;
  update public.memberships set state = 'transferred' where id = s.id;
  insert into public.memberships (gym_id, member_id, plan_id, plan_name, kind, starts_on, ends_on, price_paise, source_id, created_by)
  values (p_gym, p_to, s.plan_id, s.plan_name, s.kind, private.today(), s.ends_on, 0, s.id, auth.uid());
end $$;

create function public.cancel_plan(p_gym uuid, p_membership uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.memberships;
begin
  perform private.require_role(p_gym, '{owner}');
  select * into s from public.memberships where id = p_membership and gym_id = p_gym for update;
  if not found or s.state <> 'active' then raise exception 'That plan was not found'; end if;
  if exists (select 1 from public.payments where membership_id = s.id and removed_at is null) then
    raise exception 'Remove the payments on this plan first';
  end if;
  update public.freezes set resumed_on = private.today() where membership_id = s.id and resumed_on is null;
  update public.memberships set state = 'cancelled' where id = s.id;
end $$;

-- ---------- changing payments ----------

create function public.edit_payment(p_gym uuid, p_payment uuid, p_amount bigint, p_method text, p_reference text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.payments; s public.memberships; v_other bigint;
begin
  perform private.require_role(p_gym, '{owner,reception}');
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason for this change'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Enter an amount above zero'; end if;
  select * into p from public.payments where id = p_payment and gym_id = p_gym;
  if not found then raise exception 'That payment was not found'; end if;
  -- Same lock order as record_payment: the plan first, then its payments.
  select * into s from public.memberships where id = p.membership_id for update;
  perform 1 from public.payments where id = p_payment and removed_at is null for update;
  if not found then raise exception 'That payment was already removed'; end if;
  select coalesce(sum(amount_paise), 0) into v_other from public.payments
  where membership_id = s.id and removed_at is null and id <> p.id;
  if v_other + p_amount > s.total_paise then raise exception 'That is more than the price of the plan'; end if;
  update public.payments set amount_paise = p_amount, method = p_method, reference = trim(coalesce(p_reference, '')),
    changed_by = auth.uid(), change_reason = trim(p_reason) where id = p.id;
end $$;

create function public.remove_payment(p_gym uuid, p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_gym, '{owner,reception}');
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason for this change'; end if;
  update public.payments set removed_at = now(), changed_by = auth.uid(), change_reason = trim(p_reason)
  where id = p_payment and gym_id = p_gym and removed_at is null;
  if not found then raise exception 'That payment was not found'; end if;
end $$;

-- ---------- check-in ----------

create function public.check_in(p_gym uuid, p_member uuid, p_method text, p_anyway boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o record; v_result text; v_at timestamptz;
begin
  perform private.require_role(p_gym, '{owner,reception,trainer}');
  select * into o from public.member_overview(p_gym) where id = p_member;
  if not found then raise exception 'Member not found'; end if;
  select at into v_at from public.attendance where member_id = p_member and day = private.today();
  if found then v_result := 'already';
  elsif o.status not in ('active', 'expiring') and not coalesce(p_anyway, false) then v_result := 'blocked';
  else
    insert into public.attendance (gym_id, member_id, method, let_in_anyway, created_by)
    values (p_gym, p_member, p_method, o.status not in ('active', 'expiring'), auth.uid())
    on conflict (member_id, day) do nothing returning at into v_at;
    v_result := case when v_at is null then 'already' else 'in' end;
  end if;
  return to_jsonb(o) || jsonb_build_object('result', v_result, 'at', v_at);
end $$;

-- ---------- reminders and dashboard ----------

create function public.reminder_queue(p_gym uuid)
returns table (kind text, member_id uuid, name text, phone text, plan_name text, ends_on date,
  days_left int, due_paise bigint, last_visit timestamptz, last_sent timestamptz, last_sent_by text)
language sql stable security definer set search_path = '' as $$
  with o as (select * from public.member_overview(p_gym) where private.has_role(p_gym, '{owner,reception}')),
  q as (
    select 'expiring' as kind, o.* from o where status = 'expiring'
    union all select 'expired', o.* from o where status = 'expired' and days_left >= -30
    union all select 'dues', o.* from o where due_paise > 0
    union all select 'birthday', o.* from o where to_char(dob, 'MMDD') = to_char(private.today(), 'MMDD')
    union all select 'missed', o.* from o where status in ('active', 'expiring')
      and greatest((last_visit at time zone 'Asia/Kolkata')::date, starts_on) <= private.today() - 10)
  select q.kind, q.id, q.name, q.phone, q.plan_name, q.covered_until, q.days_left, q.due_paise, q.last_visit, r.sent_at, st.name
  from q
  left join lateral (
    select * from public.reminders where reminders.member_id = q.id and reminders.kind = q.kind
    order by sent_at desc limit 1) r on true
  left join public.staff st on st.gym_id = p_gym and st.user_id = r.sent_by
$$;

create function public.dashboard(p_gym uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := private.today(); r jsonb;
begin
  perform private.require_role(p_gym, '{owner}');
  select jsonb_build_object(
    'today', coalesce(sum(amount_paise) filter (where paid_on = d), 0),
    'cash', coalesce(sum(amount_paise) filter (where paid_on = d and method = 'cash'), 0),
    'upi', coalesce(sum(amount_paise) filter (where paid_on = d and method = 'upi'), 0),
    'card', coalesce(sum(amount_paise) filter (where paid_on = d and method = 'card'), 0),
    'month', coalesce(sum(amount_paise), 0)) into r
  from public.payments
  where gym_id = p_gym and removed_at is null and paid_on between date_trunc('month', d)::date and d;
  return r || (
    select jsonb_build_object(
      'due', coalesce(sum(due_paise), 0),
      'due_members', count(*) filter (where due_paise > 0),
      'members', count(*) filter (where status in ('active', 'expiring')),
      'frozen', count(*) filter (where status = 'frozen'),
      'expiring', count(*) filter (where status = 'expiring'),
      'joined_month', count(*) filter (where joined_on between date_trunc('month', d)::date and d))
    from public.member_overview(p_gym))
  || jsonb_build_object(
    'visits', (select count(*) from public.attendance where gym_id = p_gym and day = d),
    'let_in', (select count(*) from public.attendance where gym_id = p_gym and day = d and let_in_anyway),
    'changes_week', (select count(*) from public.payment_log where gym_id = p_gym and at > now() - interval '7 days'));
end $$;

-- ---------- links sent to members (no login; the random token is the key) ----------

create function public.public_receipt(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'gym', g.name, 'address', g.address, 'city', g.city, 'gym_phone', g.phone,
    'gstin', p.gstin, 'gst_rate', p.gst_rate, 'receipt_no', p.receipt_no, 'paid_on', p.paid_on,
    'member', m.name, 'plan', s.plan_name, 'starts_on', s.starts_on, 'ends_on', s.ends_on,
    'amount_paise', p.amount_paise, 'method', p.method, 'reference', p.reference, 'total_paise', s.total_paise,
    'due_paise', s.total_paise - coalesce((select sum(amount_paise) from public.payments
      where membership_id = s.id and removed_at is null), 0),
    'removed', p.removed_at is not null)
  from public.payments p join public.gyms g on g.id = p.gym_id
  join public.members m on m.id = p.member_id join public.memberships s on s.id = p.membership_id
  where p.public_token = p_token
$$;

create function public.public_card(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('gym', g.name, 'member', m.name)
  from public.members m join public.gyms g on g.id = m.gym_id
  where m.card_token = p_token and m.archived_at is null
$$;

-- ---------- grants ----------

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.public_receipt(uuid), public.public_card(uuid) to anon;
revoke execute on all functions in schema private from public, anon;
