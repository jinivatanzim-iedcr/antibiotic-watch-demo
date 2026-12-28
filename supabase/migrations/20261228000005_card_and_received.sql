-- Antibiotic Watch, update of 28 December 2026. Run once in Supabase after the first four files (safe to run again).
-- 1. The card goes to the corner by itself when the week's result is released. The Admin can switch this off in Settings.
-- 2. If the UH&FPO does not tap "Received" on a Saturday message within 3 days, the civil surgeon sees it on the dashboard.

create table if not exists public.message_status (
  corner_id uuid not null,
  week_start date not null,
  upazila_id uuid not null,
  district_id uuid not null,
  delivered_on date not null,
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (corner_id, week_start)
);
create index if not exists message_status_updated on public.message_status (updated_at);
drop trigger if exists aw_touch on public.message_status;
create trigger aw_touch before update on public.message_status for each row execute function app.touch();

-- The civil surgeon sees only whether a message was received, never its text or the receipts themselves.
alter table public.message_status enable row level security;
revoke all on public.message_status from anon, authenticated;
grant select on public.message_status to authenticated;
drop policy if exists aw_read on public.message_status;
create policy aw_read on public.message_status for select to authenticated using (
  ((select app.role()) = 'uhfpo' and upazila_id = (select app.upazila()))
  or ((select app.role()) = 'civil_surgeon' and district_id = (select app.district())));

create or replace function app.make_outputs(p_corner uuid, p_week date) returns void
language plpgsql security definer set search_path = public as $$
declare c public.corners; cnt public.counts; jc jsonb; jd jsonb; ndc boolean; sat date := p_week + 7; payload jsonb;
  en text; bn text; pen text; pbn text; lim_en text; lim_bn text; auto_send boolean;
begin
  select * into cnt from public.counts where corner_id = p_corner and week_start = p_week;
  if not found or cnt.released_at is null then return; end if;
  select * into c from public.corners where id = p_corner;
  jc := app.illness_json(p_corner, p_week, 'cough_cold');
  jd := app.illness_json(p_corner, p_week, 'diarrhoea');
  ndc := not exists (select 1 from public.checks where count_id = cnt.id);
  auto_send := app.setting_bool(c.district_id, 'auto_send_cards', true);

  en := 'Antibiotic Watch · Saturday ' || extract(day from sat)::int || ' ' || app.mon_en(sat) || '. ' || c.name_en || ', IMCI corner, week '
        || app.week_label_en(p_week) || '. ' || case when ndc then 'NOT YET DOUBLE-CHECKED. ' else '' end
        || app.part_en(jc, 'Cough or cold', true) || ' ' || app.part_en(jd, 'Diarrhoea without blood', false)
        || ' IMCI advises no antibiotic for either illness.';
  bn := 'অ্যান্টিবায়োটিক ওয়াচ · শনিবার ' || app.bn(extract(day from sat)::int::text) || ' ' || app.mon_bn(sat) || '। '
        || coalesce(c.name_bn, c.name_en) || ', আইএমসিআই কর্নার, ' || app.week_label_bn(p_week) || '। '
        || case when ndc then 'এখনো দ্বিতীয়বার যাচাই হয়নি। ' else '' end
        || app.part_bn(jc, 'সর্দি-কাশি', true) || ' ' || app.part_bn(jd, 'রক্ত ছাড়া ডায়রিয়া', false)
        || ' আইএমসিআই অনুযায়ী এই দুই অসুখে অ্যান্টিবায়োটিক লাগে না।';

  pen := 'Antibiotic Watch · your IMCI corner card for ' || app.week_label_en(p_week) || ' is ready. '
        || 'Cough or cold: ' || coalesce(jc->>'x','0') || ' of ' || coalesce(jc->>'n','0') || ' (' || app.pct((jc->>'prop')::numeric) || ')'
        || case when jc->>'limit' is not null and jc->>'status' <> 'baseline' then ', limit ' || app.pct((jc->>'limit')::numeric) else '' end || '. '
        || 'Diarrhoea without blood: ' || coalesce(jd->>'x','0') || ' of ' || coalesce(jd->>'n','0') || ' (' || app.pct((jd->>'prop')::numeric) || ')'
        || case when jd->>'limit' is not null and jd->>'status' <> 'baseline' then ', limit ' || app.pct((jd->>'limit')::numeric) else '' end || '. '
        || case when coalesce((jc->>'flag_open')::boolean, false) or coalesce((jd->>'flag_open')::boolean, false) then 'A red flag is open; your supervisor will visit. ' else '' end
        || 'IMCI advises no antibiotic for either illness. Please tap Received.';
  pbn := 'অ্যান্টিবায়োটিক ওয়াচ · ' || app.week_label_bn(p_week) || ' সপ্তাহের কার্ড তৈরি। '
        || 'সর্দি-কাশি: ' || app.bn(coalesce(jc->>'n','0')) || ' জনের ' || app.bn(coalesce(jc->>'x','0')) || ' জন (' || app.bn(app.pct((jc->>'prop')::numeric)) || ')'
        || case when jc->>'limit' is not null and jc->>'status' <> 'baseline' then ', সীমা ' || app.bn(app.pct((jc->>'limit')::numeric)) else '' end || '। '
        || 'রক্ত ছাড়া ডায়রিয়া: ' || app.bn(coalesce(jd->>'n','0')) || ' জনের ' || app.bn(coalesce(jd->>'x','0')) || ' জন (' || app.bn(app.pct((jd->>'prop')::numeric)) || ')'
        || case when jd->>'limit' is not null and jd->>'status' <> 'baseline' then ', সীমা ' || app.bn(app.pct((jd->>'limit')::numeric)) else '' end || '। '
        || case when coalesce((jc->>'flag_open')::boolean, false) or coalesce((jd->>'flag_open')::boolean, false) then 'লাল সংকেত খোলা আছে; সুপারভাইজার পরিদর্শনে আসবেন। ' else '' end
        || 'আইএমসিআই অনুযায়ী এই দুই অসুখে অ্যান্টিবায়োটিক লাগে না। কার্ড পেলে "পেয়েছি" চাপুন।';

  insert into public.messages as m (corner_id, upazila_id, district_id, week_start, audience, text_en, text_bn, not_double_checked)
  values (p_corner, c.upazila_id, c.district_id, p_week, 'uhfpo', en, bn, ndc)
  on conflict (corner_id, week_start, audience) do update set text_en = excluded.text_en, text_bn = excluded.text_bn,
    not_double_checked = excluded.not_double_checked, version = m.version + 1
  where (m.text_en, m.text_bn) is distinct from (excluded.text_en, excluded.text_bn);

  -- the clock for "received" starts on the day the UH&FPO's message is first made
  insert into public.message_status(corner_id, week_start, upazila_id, district_id, delivered_on)
  values (p_corner, p_week, c.upazila_id, c.district_id, app.today()) on conflict (corner_id, week_start) do nothing;

  insert into public.messages as m (corner_id, upazila_id, district_id, week_start, audience, text_en, text_bn, not_double_checked, status, sent_at)
  values (p_corner, c.upazila_id, c.district_id, p_week, 'corner', pen, pbn, ndc,
          case when auto_send then 'sent' else 'new' end, case when auto_send then now() end)
  on conflict (corner_id, week_start, audience) do update set text_en = excluded.text_en, text_bn = excluded.text_bn,
    not_double_checked = excluded.not_double_checked, version = m.version + 1
  where (m.text_en, m.text_bn) is distinct from (excluded.text_en, excluded.text_bn);

  payload := jsonb_build_object('corner_en', c.name_en, 'corner_bn', coalesce(c.name_bn, c.name_en), 'week_start', p_week,
    'count_saturday', sat, 'not_double_checked', ndc, 'cough_cold', jc, 'diarrhoea', jd);
  insert into public.cards as k (corner_id, upazila_id, district_id, week_start, payload, status, sent_at)
  values (p_corner, c.upazila_id, c.district_id, p_week, payload, case when auto_send then 'sent' else 'draft' end, case when auto_send then now() end)
  on conflict (corner_id, week_start) do update set payload = excluded.payload, version = k.version + 1
  where k.payload is distinct from excluded.payload;
end $$;

create or replace function public.aw_acknowledge(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me public.profiles; seen jsonb; v_corner uuid; v_upazila uuid; v_ver int; v_status text; v_aud text;
begin
  seen := app.mutation_seen(p); if seen is not null then return seen; end if;
  me := app.require(array['corner_provider','uhfpo']::public.app_role[]);
  if p->>'item_type' = 'card' then
    select corner_id, upazila_id, version, status, 'corner' into v_corner, v_upazila, v_ver, v_status, v_aud from public.cards where id = (p->>'item_id')::uuid;
  else
    select corner_id, upazila_id, version, status, audience into v_corner, v_upazila, v_ver, v_status, v_aud from public.messages where id = (p->>'item_id')::uuid;
  end if;
  if v_corner is null then raise exception 'AW_INVALID: no such item'; end if;
  if me.role = 'corner_provider' and (v_corner is distinct from me.corner_id or v_status <> 'sent' or v_aud <> 'corner') then raise exception 'AW_FORBIDDEN: not sent to you'; end if;
  if me.role = 'uhfpo' and v_upazila is distinct from me.upazila_id then raise exception 'AW_FORBIDDEN: not your upazila'; end if;
  insert into public.receipts(item_type, item_id, item_version, user_id, corner_id, upazila_id)
  values (p->>'item_type', (p->>'item_id')::uuid, v_ver, me.user_id, v_corner, v_upazila)
  on conflict (item_type, item_id, user_id) do update set item_version = excluded.item_version, received_at = now();
  if me.role = 'uhfpo' and p->>'item_type' = 'message' and v_aud = 'uhfpo' then
    update public.message_status ms set received_at = coalesce(ms.received_at, now())
      from public.messages m where m.id = (p->>'item_id')::uuid and ms.corner_id = m.corner_id and ms.week_start = m.week_start;
  end if;
  return app.mutation_done(p, 'aw_acknowledge', jsonb_build_object('status','ok'));
end $$;

create or replace function public.aw_admin_settings(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me public.profiles; seen jsonb; allowed text[] := array['syrup_drop_ratio','syrup_stable_ratio','syrup_min_prop','blank_alarm','offline_days','auto_send_cards','unread_days','allow_current_week'];
  s jsonb := '{}'::jsonb; k text;
begin
  seen := app.mutation_seen(p); if seen is not null then return seen; end if;
  me := app.require(array['admin']::public.app_role[]);
  for k in select jsonb_object_keys(coalesce(p->'settings','{}'::jsonb)) loop
    if k = any(allowed) then s := s || jsonb_build_object(k, p->'settings'->k); end if;
  end loop;
  update public.districts set settings = settings || s, pilot_start = coalesce(nullif(p->>'pilot_start','')::date, pilot_start) where id = me.district_id;
  return app.mutation_done(p, 'aw_admin_settings', jsonb_build_object('status','ok'));
end $$;

create or replace function public.aw_pull(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare since timestamptz := coalesce(nullif(p->>'since','')::timestamptz, '-infinity'::timestamptz); r jsonb := '{}'::jsonb; t text; v jsonb;
begin
  if auth.uid() is null then raise exception 'AW_AUTH: not signed in'; end if;
  if since <> '-infinity'::timestamptz then since := since - interval '2 minutes'; end if;
  foreach t in array array['districts','upazilas','facilities','corners','profiles','invitations','baselines','counts','count_rows','picks','checks',
    'check_answers','indicators','weekly_quality','flags','tasks','visits','messages','cards','receipts','message_status','monthly_dhis2','sync_conflicts'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(aw_row)), ''[]''::jsonb) from public.%I aw_row where aw_row.updated_at > $1', t) into v using since;
    r := r || jsonb_build_object(t, v);
  end loop;
  return r || jsonb_build_object('server_time', now(), 'today', app.today(), 'me', to_jsonb(app.me()),
                                 'summary', public.aw_monthly_summary('{}'::jsonb), 'full', since = '-infinity'::timestamptz);
end $$;

-- Data that is already there: weeks made before this update, cards that were waiting, and the switch itself.
insert into public.message_status(corner_id, week_start, upazila_id, district_id, delivered_on, received_at)
select m.corner_id, m.week_start, m.upazila_id, m.district_id, app.today(),
       (select min(r.received_at) from public.receipts r join public.profiles pr on pr.user_id = r.user_id and pr.role = 'uhfpo' where r.item_type = 'message' and r.item_id = m.id)
from public.messages m where m.audience = 'uhfpo' on conflict (corner_id, week_start) do nothing;
do $$ begin
  if not exists (select 1 from public.districts where settings ? 'unread_days') then
    update public.districts set settings = settings || '{"auto_send_cards": true, "unread_days": 3}'::jsonb;
    update public.cards set status = 'sent', sent_at = now() where status = 'draft';
    update public.messages set status = 'sent', sent_at = now() where audience = 'corner' and status = 'new';
  end if;
end $$;
