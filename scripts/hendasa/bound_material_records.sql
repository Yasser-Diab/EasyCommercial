-- Limit HD material expansion to the receipt's immutable, already validated bindings.
-- Preserve the selected Studio revision and the override/archival rules in material_records.
CREATE OR REPLACE FUNCTION ec_integration.bound_material_records(p_revision integer, p_ids text[])
 RETURNS TABLE(id text, record jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with source as (
    select coalesce(l.content->'materials'->-1,'{}') as state,
      coalesce(a.content->'assets/legacy_materials/catalog.json'->'records','[]') as base
    from hd_private.studio_library l left join hd_private.studio_assets a on a.id=l.asset_revision
    where l.revision=p_revision
  ), combined as (
    select rec->>'id' as id,rec as record,0 as priority from source cross join lateral jsonb_array_elements(base) rec
    union all
    select entry.key,entry.value,1 from source cross join lateral jsonb_each(coalesce(state->'records','{}')) entry
  ), merged as (
    select distinct on (combined.id) combined.id,combined.record from combined where combined.id=any(p_ids) order by combined.id,priority desc
  )
  select m.id,ec_integration.material_category(m.record,coalesce(state->'categoryDefinitions','{}')) from merged m cross join source
  where m.id is not null and m.id=m.record->>'id' and length(m.id) between 1 and 500
    and m.record->>'kind' in ('profiles','glass','accessories')
    and coalesce(m.record->>'active','true')<>'false'
    and coalesce(m.record->>'archived','false')<>'true'
    and not (m.record->>'kind'='profiles' and m.id ~* '^(Grar|Mafsaly)[0-9]+-[0-9]+$')
    and not (coalesce(state->'removed','[]') ? m.id);
$function$
;
revoke all on function ec_integration.bound_material_records(integer,text[]) from public,anon,authenticated;
do $upgrade$
declare
 src text:=pg_get_functiondef('public.hd_ec_bridge(text,text,text,jsonb)'::regprocedure);
 old_query text:=$before$select coalesce(jsonb_object_agg(m.id,m.record),'{}') into page from ec_integration.material_records(current_revision) m
        where exists(select 1 from jsonb_array_elements(binding.binding_records) b where b->>'id'=m.id);$before$;
 new_query text:=$after$select coalesce(jsonb_object_agg(m.id,m.record),'{}') into page
        from ec_integration.bound_material_records(current_revision,
          array(select b->>'id' from jsonb_array_elements(binding.binding_records) b)) m;$after$;
begin
 if strpos(src,old_query)=0 then raise exception 'HD bridge version changed. Check material selection first.'; end if;
 execute replace(src,old_query,new_query);
end $upgrade$;