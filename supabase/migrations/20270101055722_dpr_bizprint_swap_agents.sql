-- DPR: swap the Biz Print agents. A4 (12) and Art Board (13) belong to Saman Jha, everything else to Roshan Ghimire.
create or replace view dpr_private.bizprint_cheques as
  select v_number, gl_code, max(gl_desc) as customer_name,
         case when cls_code in (12, 13) then 'Saman Jha' else 'Roshan Ghimire' end as agent_name,
         cheque_no, cheque_date, sum(jv_amount) as amount,
         string_agg(distinct case cls_code when 8 then 'Click' when 9 then 'AMC' when 10 then 'Machine'
                      when 12 then 'A4' when 13 then 'Art Board' else 'Others' end, ', ') as class_name
    from public.dpr_bizprint_cheque_lines
   group by v_number, gl_code, 4, cheque_no, cheque_date;
