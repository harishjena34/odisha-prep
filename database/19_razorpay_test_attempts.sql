-- Run after 18. Test orders stay open until the existing capture flow confirms payment.
begin;
create table if not exists exam_private.rzp_test_attempts(
 order_id text not null references exam_private.rzp_test_orders(id) on delete cascade,
 payment_id text not null check(payment_id ~ '^pay_[A-Za-z0-9]+$'),
 status text not null check(status in ('created','authorized','failed')),
 primary key(order_id,payment_id)
);
alter table exam_private.rzp_test_attempts enable row level security;
revoke all on exam_private.rzp_test_attempts from public,anon,authenticated;

create or replace function exam_private.rzp_attempt_state(p_order text)
returns text language sql stable set search_path='' as $$
 select case when bool_or(status<>'failed') then 'pending'
             when count(*)>0 then 'failed' else 'open' end
 from exam_private.rzp_test_attempts where order_id=p_order
$$;
revoke all on function exam_private.rzp_attempt_state(text) from public,anon,authenticated;

-- Only payment IDs and statuses verified by the server are retained.
create or replace function public.rzp_test_attempts(p_order text,p_paise bigint,p_rows jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare
 o exam_private.rzp_test_orders%rowtype;
 item jsonb;
begin
 select * into o from exam_private.rzp_test_orders where id=p_order for update;
 if not found then return 'ignored'; end if;
 if o.amount::bigint*100 is distinct from p_paise or jsonb_typeof(p_rows) is distinct from 'array'
 then raise exception 'Invalid attempts'; end if;
 if o.state='paid' then return 'paid'; end if;
 for item in select value from jsonb_array_elements(p_rows) loop
  insert into exam_private.rzp_test_attempts as prev(order_id,payment_id,status)
   values(p_order,item->>'id',item->>'status')
   on conflict(order_id,payment_id) do update set status=excluded.status
   where prev.status='created' or excluded.status in ('failed','authorized');
 end loop;
 return exam_private.rzp_attempt_state(p_order);
end $$;
revoke all on function public.rzp_test_attempts(text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.rzp_test_attempts(text,bigint,jsonb) to service_role;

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
 if p_state is null or p_state not in ('all','open','paid','failed','pending') or length(term)>120
 or p_page is null or p_page not between 0 and 1000000 or p_from>p_to then raise exception 'Check filters and dates.';end if;
 with orders as (
  select o.id,o.payment,o.created,o.verified,o.amount,
    case when o.state='paid' then 'paid' else exam_private.rzp_attempt_state(o.id) end as state,
    (select count(*) from exam_private.rzp_test_attempts a where a.order_id=o.id and a.status='failed' and a.payment_id is distinct from o.payment) as failures,
    p.title,p.months,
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
  'failed',count(*) filter(where state='failed'),'pending',count(*) filter(where state='pending'),
  'gross',coalesce(sum(amount) filter(where state='paid'),0),
  'items',coalesce((select jsonb_agg(to_jsonb(q) order by q.created desc,q.id desc) from page q),'[]'::jsonb))
 into result from filtered;
 return result;
end $$;
revoke all on function public.rzp_test_history(boolean,text,text,date,date,int) from public,anon,authenticated;
grant execute on function public.rzp_test_history(boolean,text,text,date,date,int) to authenticated;
commit;
