-- Test mode only. Install once after 15_public_pricing.sql.
begin;
create table exam_private.rzp_test_orders (
 id text primary key check (id ~ '^order_[a-zA-Z0-9]+$'),
 payment text unique check (payment ~ '^pay_[a-zA-Z0-9]+$'),
 student uuid not null references auth.users on delete cascade,
 plan uuid not null references exam_private.plans,
 amount int not null check(amount>0),
 state text not null default 'open' check(state in ('open','paid')),
 created timestamptz not null default now(),
 verified timestamptz, grant_id uuid unique references exam_private.plan_requests on delete cascade
);
create unique index one_rzp_test_order on exam_private.rzp_test_orders(student,plan) where state='open';
alter table exam_private.rzp_test_orders enable row level security;
revoke all on exam_private.rzp_test_orders from public,anon,authenticated;

-- Never callable by a browser. Edge Function derives p_student from the verified session.
create function public.rzp_test_order(p_student uuid,p_plan uuid,p_step text,p_order text,p_payment text,p_amount int)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Kolkata' as $$
declare
 item exam_private.plans%rowtype;
 ord exam_private.rzp_test_orders%rowtype;
 grant_key uuid;
 stamp timestamptz;
begin
 if not exists(select from exam_private.admin_users where user_id=p_student)
 then raise exception 'Test checkout is limited to approved administrators.'; end if;
 select * into item from exam_private.plans where id=p_plan for share;
 if not found then raise exception 'Unknown plan.'; end if;
 perform 1 from public.student_profiles where id=p_student and account_status='active' for update;
 if not found then raise exception 'Save an active student profile first.'; end if;
 if p_step in ('start','check','bind') then
  select * into ord from exam_private.rzp_test_orders where student=p_student and plan=p_plan and state='open' for update;
  if p_step='check' and not found then
   return jsonb_build_object('state','missing');
  end if;
 elsif p_step in ('paid') then
  select * into ord from exam_private.rzp_test_orders where id=p_order and student=p_student and plan=p_plan for update;
  if not found then raise exception 'Unknown order.'; end if;
  if ord.state<>'open' then return jsonb_build_object('state',ord.state); end if;
 else raise exception 'Invalid action.'; end if;
 if exists(select from exam_private.plan_requests r join exam_private.plans p on p.id=r.plan
  where r.student=p_student and (p.id=p_plan or (item.months>0 and p.months>0))
   and (r.state='pending' or (r.state='active' and (r.expires is null or r.expires>clock_timestamp()))))
 then raise exception 'Already active or pending. Refresh your plans.'; end if;
 if p_step in ('start','bind','paid') then
  if not item.visible or (item.months=0 and cardinality(item.tests)<>(select count(*) from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id
    where t.id=any(item.tests) and t.requires_access and t.published and e.published))
    or (item.months>0 and not exists(select from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id where t.requires_access and t.published and e.published))
  then raise exception 'Plan unavailable.'; end if;
 end if;
 if p_step in ('bind','paid') and p_amount is distinct from item.rupees then
  raise exception 'Plan price changed.';
 end if;
 if ord.id is not null and ord.amount<>item.rupees then raise exception 'Order price changed.'; end if;
 if p_step='start' and ord.id is null then
  return jsonb_build_object('state','new','amount',item.rupees);
 elsif p_step='bind' and ord.id is null then
  insert into exam_private.rzp_test_orders(id,student,plan,amount)
  values(p_order,p_student,p_plan,item.rupees) returning * into ord;
 elsif p_step='paid' then
  if p_payment is null then raise exception 'Missing payment.'; end if;
  stamp:=clock_timestamp();
  insert into exam_private.plan_requests(student,plan,state,reviewed,expires)
  values(p_student,p_plan,'active',stamp,case when item.months>0 then stamp+make_interval(months=>item.months) end)
  returning id into grant_key;
  update exam_private.rzp_test_orders set state='paid',payment=p_payment,verified=stamp,grant_id=grant_key where id=ord.id;
  return jsonb_build_object('state','paid');
 end if;
 return jsonb_build_object('state','open','id',ord.id,'amount',ord.amount);
end $$;
revoke all on function public.rzp_test_order(uuid,uuid,text,text,text,int) from public,anon,authenticated;
grant execute on function public.rzp_test_order(uuid,uuid,text,text,text,int) to service_role;
commit;
