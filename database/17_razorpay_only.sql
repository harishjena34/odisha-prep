-- Apply after 16_razorpay_test.sql. Keep old records and plan grants intact.
begin;
-- Disable retired API entry points, including calls from old deployments.
do $$
declare fn regprocedure;
begin
 for fn in select p.oid::regprocedure from pg_catalog.pg_proc p
 join pg_catalog.pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in
 ('cf_test_order','cf_test_details','cf_webhook_test','cf_open_test_orders','payment_history')
 loop
  execute format('revoke execute on function %s from public, anon, authenticated, service_role',fn);
 end loop;
end $$;
create index if not exists rzp_history_recent on exam_private.rzp_test_orders(created desc,id desc);
create index if not exists rzp_history_owner on exam_private.rzp_test_orders(student,created desc,id desc);

create or replace function public.rzp_test_history(p_admin boolean default false,p_state text default 'all',
 p_search text default '',p_from date default null,p_to date default null,p_page integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='Asia/Kolkata' as $$
declare
 uid uuid:=auth.uid();
 term text:=lower(btrim(coalesce(p_search,'')));
 result jsonb;
begin
 if uid is null or p_admin is null or (p_admin and public.exam_can_manage() is not true)
 or not exists(select from public.student_profiles where id=uid and account_status='active')
 then raise exception 'Active profile and appropriate access required.' using errcode='42501';end if;
 if p_state is null or p_state not in ('all','open','paid') or length(term)>120
 or p_page is null or p_page not between 0 and 1000000 or p_from>p_to then raise exception 'Check filters and dates.';end if;
 with orders as (
  select o.id,o.payment,o.created,o.verified,o.amount,o.state,p.title,p.months,
    case when p_admin then s.full_name end as name,case when p_admin then o.student end as student
  from exam_private.rzp_test_orders o join exam_private.plans p on p.id=o.plan
  left join public.student_profiles s on s.id=o.student
  where (p_admin or o.student=uid)
    and (p_from is null or o.created>=p_from::timestamptz) and (p_to is null or o.created<(p_to+1)::timestamptz)
    and (term='' or strpos(lower(p.title),term)>0 or strpos(lower(o.id),term)>0
       or strpos(lower(o.payment),term)>0
       or (p_admin and (strpos(lower(s.full_name),term)>0 or strpos(o.student::text,term)>0)))
 ), filtered as (
  select * from orders where p_state='all' or state=p_state
 ), page as (
  select * from filtered order by created desc,id desc limit 10 offset p_page*10
 )
 select jsonb_build_object('total',count(*),'paid',count(*) filter(where state='paid'),
  'open',count(*) filter(where state='open'),
  'gross',coalesce(sum(amount) filter(where state='paid'),0),
  'items',coalesce((select jsonb_agg(to_jsonb(q) order by q.created desc,q.id desc) from page q),'[]'::jsonb))
 into result from filtered;
 return result;
end $$;
revoke all on function public.rzp_test_history(boolean,text,text,date,date,int) from public,anon,authenticated;
grant execute on function public.rzp_test_history(boolean,text,text,date,date,int) to authenticated;
commit;
