-- Tasquill — planes de pago por usuarios.
-- Planes: Starter (3 usuarios, $99), Pro (10, $249), Business (25, $499), Enterprise (a medida).
-- Usuario extra: $25 / $20 / $15 al mes. Los técnicos de campo cuentan como medio usuario; subcontratistas gratis.
-- Anual = 10 meses (2 gratis). Prueba de 14 días con el plan Pro (hasta 10 usuarios), sin tarjeta.
-- La empresa principal (Nexis Power) es ilimitada y no paga (plan 'internal').
-- Si una empresa no paga: 7 días de gracia y luego queda en solo lectura. Nunca se borran datos.
-- El cobro lo hace la función opsboss-billing con la cuenta de Stripe de Tasquill (no la de cada empresa).

-- ── 1. Columnas de plan en la empresa ──
alter table public.opsboss_companies
  add column if not exists plan text not null default 'trial',
  add column if not exists billing_status text not null default 'trialing',
  add column if not exists trial_ends_at timestamptz default (now() + interval '14 days'),
  add column if not exists grace_until timestamptz,
  add column if not exists billing_interval text not null default 'month',
  add column if not exists seat_limit integer,
  add column if not exists ai_quota integer,
  add column if not exists stripe_customer text,
  add column if not exists stripe_subscription text,
  add column if not exists mrr numeric not null default 0,
  add column if not exists billing_updated_at timestamptz;
do $$ begin
  alter table public.opsboss_companies add constraint opsboss_companies_plan_chk check (plan in ('trial', 'starter', 'pro', 'business', 'enterprise', 'internal'));
  alter table public.opsboss_companies add constraint opsboss_companies_billing_chk check (billing_status in ('trialing', 'active', 'past_due', 'canceled', 'free'));
  alter table public.opsboss_companies add constraint opsboss_companies_interval_chk check (billing_interval in ('month', 'year'));
exception when duplicate_object then null; end $$;
create unique index if not exists opsboss_companies_stripe_sub on public.opsboss_companies (stripe_subscription) where stripe_subscription is not null;
update public.opsboss_companies set plan = 'internal', billing_status = 'free', trial_ends_at = null where is_home;

-- ── 2. Planes ──
create or replace function opsboss_private.plan_info(p text) returns jsonb language sql immutable set search_path = public
as $$ select case p
  when 'trial' then '{"name":"Free trial","included":10,"base":0,"extra":0,"ai":50}'
  when 'starter' then '{"name":"Starter","included":3,"base":99,"extra":25,"ai":50}'
  when 'pro' then '{"name":"Pro","included":10,"base":249,"extra":20,"ai":200}'
  when 'business' then '{"name":"Business","included":25,"base":499,"extra":15,"ai":600}'
  when 'enterprise' then '{"name":"Enterprise","included":null,"base":0,"extra":0,"ai":null}'
  else '{"name":"Internal","included":null,"base":0,"extra":0,"ai":null}' end::jsonb $$;

-- Usuarios que cuentan: oficina = 1, técnico = ½ (redondeado hacia arriba), subcontratista = 0.
-- Las invitaciones pendientes (vigentes) reservan su lugar.
create or replace function opsboss_private.seat_counts(p_cid uuid) returns jsonb language sql stable security definer set search_path = public
as $$
  with p as (
    select role from public.opsboss_members where company_id = p_cid
    union all
    select i.role from public.opsboss_invites i where i.company_id = p_cid and (i.expires_at is null or i.expires_at > now())
      and not exists (select 1 from public.opsboss_members m where m.company_id = p_cid and lower(m.email) = lower(i.email)))
  select jsonb_build_object('office', count(*) filter (where role not in ('tech', 'sub')), 'techs', count(*) filter (where role = 'tech'), 'subs', count(*) filter (where role = 'sub'),
    'used', count(*) filter (where role not in ('tech', 'sub')) + ceil(count(*) filter (where role = 'tech') / 2.0)::int) from p
$$;

-- Máximo de usuarios que se pueden tener ahora (null = sin límite; los extras se cobran solos).
create or replace function opsboss_private.seat_cap(p_cid uuid) returns integer language sql stable security definer set search_path = public
as $$
  select case
    when c.is_home or c.plan = 'internal' then null
    when c.plan = 'enterprise' then c.seat_limit
    when c.billing_status = 'trialing' then coalesce(c.seat_limit, (opsboss_private.plan_info('trial')->>'included')::int)
    when c.billing_status in ('active', 'free') then c.seat_limit
    else 0 end
  from public.opsboss_companies c where c.id = p_cid
$$;

-- ¿Puede la empresa guardar cambios? (pagando, en prueba vigente o dentro de los 7 días de gracia)
create or replace function opsboss_private.company_writable(p_cid uuid) returns boolean language sql stable security definer set search_path = public
as $$
  select coalesce((select c.status = 'active' and (c.is_home or c.plan = 'internal' or c.billing_status in ('active', 'free')
      or (c.billing_status = 'trialing' and (c.trial_ends_at is null or c.trial_ends_at > now()))
      or (c.grace_until is not null and c.grace_until > now()))
    from public.opsboss_companies c where c.id = p_cid), false)
$$;

create or replace function opsboss_private.billing_json(p_cid uuid) returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('plan', c.plan, 'planName', opsboss_private.plan_info(c.plan)->>'name', 'status', c.billing_status, 'interval', c.billing_interval,
    'trialEndsAt', c.trial_ends_at, 'graceUntil', c.grace_until, 'writable', opsboss_private.company_writable(c.id),
    'included', coalesce(c.seat_limit, (opsboss_private.plan_info(c.plan)->>'included')::int), 'cap', opsboss_private.seat_cap(c.id),
    'extraPrice', (opsboss_private.plan_info(c.plan)->>'extra')::int, 'aiQuota', coalesce(c.ai_quota, (opsboss_private.plan_info(c.plan)->>'ai')::int),
    'hasSubscription', c.stripe_subscription is not null, 'mrr', c.mrr) || opsboss_private.seat_counts(c.id)
  from public.opsboss_companies c where c.id = p_cid
$$;

-- ── 3. Solo lectura si la empresa no tiene un plan vigente ──
do $$
declare d text; old text := 'if r is null or p_cid is distinct from opsboss_private.my_company() then return false; end if;';
begin
  d := pg_get_functiondef('opsboss_private.can_write(uuid, text, text, jsonb)'::regprocedure);
  if position('company_writable' in d) = 0 then
    if position(old in d) = 0 then raise exception 'can_write: marker not found'; end if;
    execute replace(d, old, old || E'\n  if not opsboss_private.company_writable(p_cid) then return false; end if;');
  end if;
  d := pg_get_functiondef('opsboss_private.can_file(text, boolean)'::regprocedure);
  old := 'if r is null or opsboss_private.file_company(p_name) is distinct from opsboss_private.my_company() then return false; end if;';
  if position('company_writable' in d) = 0 then
    if position(old in d) = 0 then raise exception 'can_file: marker not found'; end if;
    execute replace(d, old, old || E'\n  if p_write and not opsboss_private.company_writable(opsboss_private.my_company()) then return false; end if;');
  end if;
end $$;

-- ── 4. Invitaciones: solo por la función (que revisa el límite de usuarios) ──
drop policy if exists opsboss_invites_admin on public.opsboss_invites;
drop policy if exists opsboss_invites_select on public.opsboss_invites;
drop policy if exists opsboss_invites_delete on public.opsboss_invites;
create policy opsboss_invites_select on public.opsboss_invites for select using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_admin()));
create policy opsboss_invites_delete on public.opsboss_invites for delete using (company_id = (select opsboss_private.my_company()) and (select opsboss_private.opsboss_is_admin()) and (role <> 'owner' or (select opsboss_private.opsboss_role()) = 'owner'));

create or replace function public.opsboss_invite_create(p_email text, p_role text, p_name text) returns text language plpgsql security definer set search_path = public
as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); v_email text := lower(trim(coalesce(p_email, ''))); v_cid uuid := opsboss_private.my_company();
  v_cap int; v_seats jsonb; v_old text; v_new int;
begin
  if not opsboss_private.opsboss_is_admin() then raise exception 'not allowed'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid email'; end if;
  if p_role not in ('owner', 'admin', 'office', 'tech', 'sales', 'ops', 'purchasing', 'finance', 'sub', 'sales_manager', 'ops_manager', 'marketing', 'scheduler') then raise exception 'invalid role'; end if;
  if p_role = 'owner' and opsboss_private.opsboss_role() <> 'owner' then raise exception 'only an owner can invite an owner'; end if;
  if exists (select 1 from public.opsboss_members where lower(email) = v_email and company_id <> v_cid) then raise exception 'this email already belongs to another company on Tasquill'; end if;
  if not opsboss_private.company_writable(v_cid) then raise exception 'SEAT_LIMIT: Your Tasquill plan is not active. Choose a plan in Settings → Plan & billing to invite users.'; end if;
  v_cap := opsboss_private.seat_cap(v_cid);
  if v_cap is not null then
    v_seats := opsboss_private.seat_counts(v_cid);
    select role into v_old from public.opsboss_invites where company_id = v_cid and email = v_email and (expires_at is null or expires_at > now());
    -- Lugares después de esta invitación (si reemplaza una invitación vigente, se cambia su rol).
    v_new := (v_seats->>'office')::int + case when p_role in ('tech', 'sub') then 0 else 1 end - case when v_old is not null and v_old not in ('tech', 'sub') then 1 else 0 end
      + ceil(((v_seats->>'techs')::int + case when p_role = 'tech' then 1 else 0 end - case when v_old = 'tech' then 1 else 0 end) / 2.0)::int;
    if p_role <> 'sub' and v_new > v_cap and v_new > (v_seats->>'used')::int then
      raise exception 'SEAT_LIMIT: Your plan allows % users and you have %. Upgrade in Settings → Plan & billing to add more.', v_cap, (v_seats->>'used')::int;
    end if;
  end if;
  insert into public.opsboss_invites (company_id, email, role, name, token, expires_at, invited_by)
    values (v_cid, v_email, p_role, nullif(trim(coalesce(p_name, '')), ''), v_token, now() + interval '14 days', auth.uid())
    on conflict (company_id, email) do update set role = excluded.role, name = coalesce(excluded.name, public.opsboss_invites.name), token = excluded.token, expires_at = excluded.expires_at, invited_by = excluded.invited_by, created_at = now();
  return v_token;
end $$;

-- Cambiar un técnico a usuario de oficina también respeta el límite.
create or replace function opsboss_private.members_seat_guard() returns trigger language plpgsql security definer set search_path = public
as $$
declare v_cap int := opsboss_private.seat_cap(new.company_id); v_used int;
begin
  if v_cap is null or new.role is not distinct from old.role then return new; end if;
  v_used := (opsboss_private.seat_counts(new.company_id)->>'used')::int;
  if v_used > v_cap and (old.role in ('tech', 'sub')) and new.role not in ('tech', 'sub') then
    raise exception 'SEAT_LIMIT: Your plan allows % users and you have %. Upgrade in Settings → Plan & billing first.', v_cap, v_used - 1;
  end if;
  return new;
end $$;
drop trigger if exists opsboss_members_seat_guard on public.opsboss_members;
create trigger opsboss_members_seat_guard after update of role on public.opsboss_members for each row execute function opsboss_private.members_seat_guard();

-- ── 5. Lo que ve el usuario ──
create or replace function public.opsboss_my_access() returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('role', opsboss_private.opsboss_role(), 'perms', to_jsonb(opsboss_private.my_perms()), 'techId', opsboss_private.my_tech_id(),
    'company', (select jsonb_build_object('id', c.id, 'name', c.name, 'home', c.is_home, 'status', c.status) from public.opsboss_companies c where c.id = opsboss_private.my_company()),
    'billing', case when opsboss_private.opsboss_role() is not null then opsboss_private.billing_json(opsboss_private.my_company()) end,
    'superadmin', opsboss_private.is_superadmin())
$$;

-- ── 6. Super-admin: ver y cambiar planes ──
create or replace function public.opsboss_admin_companies() returns jsonb language plpgsql stable security definer set search_path = public
as $$
begin
  if not opsboss_private.is_superadmin() then raise exception 'not allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'home', c.is_home, 'status', c.status, 'createdAt', c.created_at,
      'users', (select count(*) from public.opsboss_members m where m.company_id = c.id),
      'owners', (select coalesce(jsonb_agg(jsonb_build_object('email', m.email, 'name', m.name)), '[]') from public.opsboss_members m where m.company_id = c.id and m.role = 'owner'),
      'pending', (select coalesce(jsonb_agg(jsonb_build_object('email', i.email, 'role', i.role, 'expires', i.expires_at)), '[]') from public.opsboss_invites i where i.company_id = c.id),
      'records', (select count(*) from public.opsboss_records r where r.company_id = c.id),
      'billing', opsboss_private.billing_json(c.id)) order by c.is_home desc, c.created_at desc)
    from public.opsboss_companies c), '[]'::jsonb);
end $$;

-- Plan manual (Enterprise, cobro fuera de Stripe, extender la prueba). No toca la suscripción de Stripe.
create or replace function public.opsboss_admin_set_plan(p_company uuid, p_plan text, p_billing text, p_seat_limit integer, p_trial_days integer, p_ai_quota integer)
returns jsonb language plpgsql security definer set search_path = public
as $$
begin
  if not opsboss_private.is_superadmin() then raise exception 'not allowed'; end if;
  if exists (select 1 from public.opsboss_companies where id = p_company and is_home) then raise exception 'the main company is always unlimited'; end if;
  if p_plan not in ('trial', 'starter', 'pro', 'business', 'enterprise') then raise exception 'bad plan'; end if;
  if p_billing not in ('trialing', 'active', 'past_due', 'canceled', 'free') then raise exception 'bad billing status'; end if;
  if p_seat_limit is not null and (p_seat_limit < 1 or p_seat_limit > 10000) then raise exception 'bad seat limit'; end if;
  update public.opsboss_companies set plan = p_plan, billing_status = p_billing, seat_limit = p_seat_limit, ai_quota = p_ai_quota,
    trial_ends_at = case when p_trial_days is not null then now() + make_interval(days => greatest(0, least(p_trial_days, 365))) else trial_ends_at end,
    grace_until = case when p_billing in ('active', 'free', 'trialing') then null else grace_until end, billing_updated_at = now()
  where id = p_company;
  return opsboss_private.billing_json(p_company);
end $$;

revoke all on function public.opsboss_admin_set_plan(uuid, text, text, integer, integer, integer) from public, anon;
grant execute on function public.opsboss_admin_set_plan(uuid, text, text, integer, integer, integer) to authenticated;
revoke all on function opsboss_private.plan_info(text), opsboss_private.seat_counts(uuid), opsboss_private.seat_cap(uuid), opsboss_private.company_writable(uuid), opsboss_private.billing_json(uuid) from public, anon;
