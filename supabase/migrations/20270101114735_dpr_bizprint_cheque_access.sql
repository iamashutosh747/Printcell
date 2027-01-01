-- The Biz Print cheque pages switch from Print Cell's DPR access to the new Biz Print access.
do $patch$
declare fn text; def text;
        old text := $s$not exists (select 1 from dpr_private.auth(null) r where r.role in ('full', 'pdc'))$s$;
        new text := $s$coalesce(dpr_private.biz_role(), '') not in ('full', 'pdc')$s$;
begin
  foreach fn in array array['public.dpr_bizprint_data()', 'public.dpr_bizprint_set_sent(text,text,text,boolean)',
                            'public.dpr_bizprint_sent_list(date,date)'] loop
    def := pg_get_functiondef(fn::regprocedure);
    if (length(def) - length(replace(def, old, ''))) / length(old) <> 1 then
      raise exception 'expected one match in %', fn;
    end if;
    execute replace(def, old, new);
  end loop;
end $patch$;
