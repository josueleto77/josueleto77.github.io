-- Workflow events (coll = 'wfevents') are written by opsboss-ghl-webhook and read by opsboss-workflows,
-- both with the service role. No app user reads or writes them (keeps message text out of the browser).
do $$
declare d text;
begin
  d := pg_get_functiondef('opsboss_private.can_read_as'::regproc);
  if position('wfevents' in d) = 0 then
    d := replace(d, '  if p_coll = ''payplans'' then',
      '  if p_coll = ''wfevents'' then return false; end if;' || chr(10) || '  if p_coll = ''payplans'' then');
    execute d;
  end if;
  d := pg_get_functiondef('opsboss_private.can_write_as'::regproc);
  if position('wfevents' in d) = 0 then
    d := replace(d, '  if p_coll = ''payplans'' then',
      '  if p_coll = ''wfevents'' then return false; end if;' || chr(10) || '  if p_coll = ''payplans'' then');
    execute d;
  end if;
end $$;
