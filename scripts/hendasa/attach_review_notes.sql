-- HD Studio intentionally produces an empty, held draft for unqualified
-- geometry. Preserve the operator's review sheet as readable project notes.
-- The original signed rows and technical IDs remain on the private receipt.
create function ec_integration.review_notes(snapshot jsonb)
returns text language sql immutable security invoker set search_path = ''
as $$
 select 'مراجعة هندسية فقط | EC · ' || coalesce(snapshot #>> '{metadata,workOrderNumber}',snapshot->>'order')
    || ' · R' || (snapshot->>'revision') || E'\nمقاسات الموقع بالسنتيمتر قبل التخصيم · لا تعتمد للتصنيع\n' ||
    string_agg(concat_ws(' · ',nullif(r->>'tag',''),nullif(r->>'location',''),
        'عدد ' || (r->>'quantity'),
        trim_scale((r#>>'{survey,width}')::numeric/10)::text || ' × ' ||
        trim_scale((r#>>'{survey,height}')::numeric/10)::text || ' سم',
        (select string_agg(v,' | ' order by i) from jsonb_array_elements_text(r->'unreviewedFields') with ordinality a(v,i))
      ), E'\n' order by n)
 from jsonb_array_elements(snapshot->'rows') with ordinality t(r,n)
$$;
revoke all on function ec_integration.review_notes(jsonb) from public,anon,authenticated;
create function ec_integration.attach_review_notes()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare summary text;
begin
 if new.result->'manufacturingAllowed' is distinct from 'false'::jsonb
    or new.snapshot->>'schema' is distinct from 'ec.hd.pilot.v1'
    or exists(select 1 from jsonb_array_elements(new.result->'rows') r where r->>'state' is distinct from 'held')
    or exists(select 1 from jsonb_array_elements(new.snapshot->'rows') r where
        r->>'caseId' is distinct from 'ec-review-v1'
        or r#>>'{survey,basis}' is distinct from 'site_opening'
        or r#>>'{survey,unit}' is distinct from 'mm'
        or coalesce(r#>>'{survey,width}','') !~ '^[0-9]{1,6}(\.[0-9]{1,6})?$'
        or coalesce(r#>>'{survey,height}','') !~ '^[0-9]{1,6}(\.[0-9]{1,6})?$')
 then return new;end if;
 summary=ec_integration.review_notes(new.snapshot);
 update hd_private.studio_documents d
 set document=jsonb_set(d.document,'{metadata,notes}',to_jsonb(summary))
 where d.estimate_id=new.estimate_id and not d.validated
   and d.document#>>'{metadata,easyCommercial,origin}'=new.origin
   and d.document#>>'{metadata,easyCommercial,order}'=new.source_order
   and coalesce(d.document#>>'{metadata,notes}','')=''
   and summary is not null;
 return new;
end $$;
revoke all on function ec_integration.attach_review_notes() from public,anon,authenticated;
create trigger attach_ec_review_notes after insert on ec_integration.receipts
for each row when (new.batch in ('review-base','review-vo','review-addition','review-factory_correction'))
execute function ec_integration.attach_review_notes();
