-- Contractor pay plans live in coll = 'payplans' (one record per contractor, data.techId).
-- Read: owner/admin/finance/ops see all; a tech/sub sees only their own. Write: owner/admin/finance.
do $$
declare d text;
begin
  d := pg_get_functiondef('opsboss_private.can_read_as'::regproc);
  if position('payplans' in d) = 0 then
    d := replace(d, '  if p_coll = ''compdocs'' then',
      '  if p_coll = ''payplans'' then return r in (''owner'', ''admin'', ''finance'', ''ops'', ''ops_manager'') or (r in (''tech'', ''sub'') and p_data->>''techId'' = opsboss_private.my_tech_id()); end if;' || chr(10) || '  if p_coll = ''compdocs'' then');
    execute d;
  end if;
  d := pg_get_functiondef('opsboss_private.can_write_as'::regproc);
  if position('payplans' in d) = 0 then
    d := replace(d, '  if p_coll = ''compdocs'' then',
      '  if p_coll = ''payplans'' then return r in (''owner'', ''admin'', ''finance''); end if;' || chr(10) || '  if p_coll = ''compdocs'' then');
    execute d;
  end if;
end $$;
