-- Server workflow engine: every 5 minutes pg_cron calls the edge function opsboss-workflows.
-- The call carries a random token kept in a private table (never in code, never in chat); the function checks it
-- with opsboss_wf_cron_ok(), which only the service role can call.
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists opsboss_private.wf_cron (id int primary key default 1 check (id = 1), token text not null);
insert into opsboss_private.wf_cron (token) values (encode(extensions.gen_random_bytes(32), 'hex')) on conflict (id) do nothing;
revoke all on opsboss_private.wf_cron from public, anon, authenticated;

create or replace function public.opsboss_wf_cron_ok(p_token text) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from opsboss_private.wf_cron where token = p_token and length(p_token) >= 32) $$;
revoke all on function public.opsboss_wf_cron_ok(text) from public, anon, authenticated;
grant execute on function public.opsboss_wf_cron_ok(text) to service_role;

-- Last run per company (the app shows it on the Workflows page and stops running timers itself while it is fresh).
create table if not exists public.opsboss_wf_engine (
  company_id uuid primary key references public.opsboss_companies(id) on delete cascade,
  last_run timestamptz, last_ms int, last_result jsonb
);
alter table public.opsboss_wf_engine enable row level security;
revoke all on public.opsboss_wf_engine from anon, authenticated;

create or replace function public.opsboss_wf_engine_status() returns jsonb
language sql stable security definer set search_path = '' as
$$ select coalesce((select jsonb_build_object('lastRun', e.last_run, 'ms', e.last_ms, 'result', e.last_result)
     from public.opsboss_wf_engine e where e.company_id = opsboss_private.my_company()), '{}'::jsonb) $$;
revoke all on function public.opsboss_wf_engine_status() from public, anon;
grant execute on function public.opsboss_wf_engine_status() to authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'opsboss-workflows';
select cron.schedule('opsboss-workflows', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://nkmgpsbqmqwlsaxtbgaq.supabase.co/functions/v1/opsboss-workflows',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-wf-token', (select token from opsboss_private.wf_cron where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
$$);
