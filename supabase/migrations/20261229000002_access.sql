-- Who can see and change what. Nothing is reachable unless granted here.

create function private.has_role(p_gym uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff
    where gym_id = p_gym and user_id = auth.uid() and active and role = any (p_roles))
$$;

create function private.require_role(p_gym uuid, p_roles text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role(p_gym, p_roles) then
    raise exception 'Your login does not allow this' using errcode = '42501';
  end if;
end $$;

revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public;
grant execute on function private.has_role(uuid, text[]) to authenticated;
grant execute on function private.today() to authenticated;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated, public;
alter default privileges revoke execute on functions from public;

create policy "staff see their gym" on public.gyms for select to authenticated
  using (private.has_role(id, '{owner,reception,trainer}'));
create policy "owner edits gym" on public.gyms for update to authenticated
  using (private.has_role(id, '{owner}')) with check (private.has_role(id, '{owner}'));
grant update (name, phone, address, city, gstin, gst_rate, upi_id, message_language) on public.gyms to authenticated;

create policy "staff see colleagues" on public.staff for select to authenticated
  using (private.has_role(gym_id, '{owner,reception,trainer}'));

create policy "staff see plans" on public.plans for select to authenticated
  using (private.has_role(gym_id, '{owner,reception,trainer}'));
create policy "owner adds plans" on public.plans for insert to authenticated
  with check (private.has_role(gym_id, '{owner}'));
create policy "owner edits plans" on public.plans for update to authenticated
  using (private.has_role(gym_id, '{owner}')) with check (private.has_role(gym_id, '{owner}'));
grant insert (gym_id, name, kind, months, sessions, price_paise, joining_fee_paise) on public.plans to authenticated;
grant update (name, months, sessions, price_paise, joining_fee_paise, active) on public.plans to authenticated;

create policy "staff see members" on public.members for select to authenticated
  using (private.has_role(gym_id, '{owner,reception,trainer}'));
create policy "desk edits members" on public.members for update to authenticated
  using (private.has_role(gym_id, '{owner,reception}')) with check (private.has_role(gym_id, '{owner,reception}'));
grant update (name, phone, dob, emergency_name, emergency_phone, photo_path, joined_on) on public.members to authenticated;

create policy "owner and trainers see health notes" on public.member_health for select to authenticated
  using (private.has_role(gym_id, '{owner,trainer}'));

create policy "desk sees memberships" on public.memberships for select to authenticated
  using (private.has_role(gym_id, '{owner,reception}'));
create policy "desk sees freezes" on public.freezes for select to authenticated
  using (private.has_role(gym_id, '{owner,reception}'));
create policy "desk sees payments" on public.payments for select to authenticated
  using (private.has_role(gym_id, '{owner,reception}'));
create policy "owner sees payment log" on public.payment_log for select to authenticated
  using (private.has_role(gym_id, '{owner}'));
create policy "staff see attendance" on public.attendance for select to authenticated
  using (private.has_role(gym_id, '{owner,reception,trainer}'));

create policy "desk sees reminders" on public.reminders for select to authenticated
  using (private.has_role(gym_id, '{owner,reception}'));
create policy "desk logs reminders" on public.reminders for insert to authenticated
  with check (private.has_role(gym_id, '{owner,reception}') and sent_by = auth.uid());
grant insert (gym_id, member_id, kind, sent_by) on public.reminders to authenticated;
-- receipt_counters has no policy: only the payment functions touch it.

-- Photos: private bucket, files at <gym id>/<member id>/<file>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('member-photos', 'member-photos', false, 1048576, '{image/jpeg}');

create function private.photo_gym(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$' then split_part(p_name, '/', 1)::uuid end
$$;
grant execute on function private.photo_gym(text) to authenticated;
create policy "staff see photos" on storage.objects for select to authenticated
  using (bucket_id = 'member-photos' and private.has_role(private.photo_gym(name), '{owner,reception,trainer}'));
create policy "desk adds photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'member-photos' and private.has_role(private.photo_gym(name), '{owner,reception}'));
create policy "desk removes photos" on storage.objects for delete to authenticated
  using (bucket_id = 'member-photos' and private.has_role(private.photo_gym(name), '{owner,reception}'));
