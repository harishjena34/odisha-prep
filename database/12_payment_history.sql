-- Step 13, once after 11_cashfree_test.sql. Sandbox reporting only.
begin;
create index cf_history_recent on exam_private.cf_test_orders(created desc,id desc);
create index cf_history_owner on exam_private.cf_test_orders(student,created desc,id desc);
create table exam_private.cf_test_attempts (
 order_key uuid not null references exam_private.cf_test_orders on delete cascade,
 payment_id text not null check(payment_id ~ '^[A-Za-z0-9_-]{1,80}$'),
 status text not null check(status in ('SUCCESS','FAILED','PENDING','NOT_ATTEMPTED','USER_DROPPED','CANCELLED','VOID')),
 attempted timestamptz not null,
 primary key(order_key,payment_id)
);
alter table exam_private.cf_test_attempts enable row level security;
revoke all on exam_private.cf_test_attempts from public,anon,authenticated;
alter table exam_private.cf_test_orders add column attempts_checked timestamptz;

-- Server obtains the order from our database, never a gateway URL from the browser.
create function public.cf_test_details(p_actor uuid,p_order uuid,p_rows jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 o exam_private.cf_test_orders%rowtype;
begin
 if not exists(select from exam_private.admin_users a join public.student_profiles s on s.id=a.user_id
  where a.user_id=p_actor and s.account_status='active') then raise exception 'Admin required.' using errcode='42501';end if;
 select * into o from exam_private.cf_test_orders where id=p_order for update;
 if not found then raise exception 'Unknown order.';end if;
 if p_rows is not null then
  if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>500 then raise exception 'Invalid attempt list.';end if;
  insert into exam_private.cf_test_attempts as prev(order_key,payment_id,status,attempted)
  select o.id,x.payment_id,x.status,x.attempted from jsonb_to_recordset(p_rows) as x(payment_id text,status text,attempted timestamptz)
  on conflict(order_key,payment_id) do update set status=excluded.status
  where prev.status in ('PENDING','NOT_ATTEMPTED') or excluded.status='SUCCESS';
  update exam_private.cf_test_orders set attempts_checked=clock_timestamp() where id=o.id;
 end if;
 return jsonb_build_object('amount',o.amount,'id','test_'||replace(o.id::text,'-',''));
end $$;
revoke all on function public.cf_test_details(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cf_test_details(uuid,uuid,jsonb) to service_role;

create function public.payment_history(p_admin boolean default false,p_state text default 'all',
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
 if p_state is null or p_state not in ('all','open','paid','closed','failed') or length(term)>120
 or p_page is null or p_page not between 0 and 1000000 or p_from>p_to then raise exception 'Check filters and dates.';end if;
 with orders as (
  select o.id,'test_'||replace(o.id::text,'-','') as ref,o.created,o.verified,o.amount,o.state,o.attempts_checked,
    p.title,p.months,case when p_admin then s.full_name end as name,case when p_admin then o.student end as student,
    (select count(*) from exam_private.cf_test_attempts a where a.order_key=o.id and a.status='FAILED') as failures
  from exam_private.cf_test_orders o join exam_private.plans p on p.id=o.plan
  left join public.student_profiles s on s.id=o.student
  where (p_admin or o.student=uid)
    and (p_from is null or o.created>=p_from::timestamptz) and (p_to is null or o.created<(p_to+1)::timestamptz)
    and (term='' or strpos(lower(p.title),term)>0 or strpos('test_'||replace(o.id::text,'-',''),term)>0
       or (p_admin and (strpos(lower(s.full_name),term)>0 or strpos(o.student::text,term)>0))
       or exists(select from exam_private.cf_test_attempts a where a.order_key=o.id and strpos(lower(a.payment_id),term)>0))
 ), filtered as (
  select * from orders where p_state='all' or state=p_state or (p_state='failed' and failures>0)
 ), page as (
  select * from filtered order by created desc,id desc limit 10 offset p_page*10
 )
 select jsonb_build_object('total',count(*),'paid',count(*) filter(where state='paid'),
  'open',count(*) filter(where state='open'),'closed',count(*) filter(where state='closed'),
  'gross',coalesce(sum(amount) filter(where state='paid'),0),'failed',coalesce(sum(failures),0),
  'unchecked',count(*) filter(where attempts_checked is null),
  'items',coalesce((select jsonb_agg(to_jsonb(q)||jsonb_build_object('attempts',
    coalesce((select jsonb_agg(jsonb_build_object('id',a.payment_id,'status',a.status,'time',a.attempted)
      order by a.attempted desc,a.payment_id) from exam_private.cf_test_attempts a where a.order_key=q.id),'[]'::jsonb))
    order by q.created desc,q.id desc) from page q),'[]'::jsonb))
 into result from filtered;
 return result;
end $$;
revoke all on function public.payment_history(boolean,text,text,date,date,int) from public,anon,authenticated;
grant execute on function public.payment_history(boolean,text,text,date,date,int) to authenticated;
commit;
