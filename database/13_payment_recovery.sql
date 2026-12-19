-- Install once after Step 13. Sandbox only.
begin;
create table exam_private.cf_test_notifications (
 order_key uuid references exam_private.cf_test_orders on delete cascade,
 payment_id text not null check(payment_id ~ '^[A-Za-z0-9_-]{1,80}$'),
 outcome text not null check(outcome in ('SUCCESS','FAILED','USER_DROPPED')),
 received timestamptz not null default now(),
 primary key(order_key,payment_id,outcome)
);
alter table exam_private.cf_test_notifications enable row level security;
revoke all on exam_private.cf_test_notifications from public,anon,authenticated;

-- This RPC is available only to the signature-verifying backend.
create function public.cf_webhook_test(p_order uuid,p_payment text,p_status text,
 p_commit boolean default false,p_time timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 o exam_private.cf_test_orders%rowtype;
 result jsonb;
begin
 if p_status is null or p_status not in ('SUCCESS','FAILED','USER_DROPPED')
  or p_payment is null or p_payment !~ '^[A-Za-z0-9_-]{1,80}$' then raise exception 'Invalid notification';end if;
 select * into o from exam_private.cf_test_orders where id=p_order;
 if not found then return jsonb_build_object('state','ignored');end if;
 if exists(select from exam_private.cf_test_notifications where order_key=p_order and payment_id=p_payment and outcome=p_status)
 then return jsonb_build_object('state','duplicate');end if;
 if p_commit is not true then
  return jsonb_build_object('state','known','amount',o.amount,'customer',replace(o.student::text,'-',''));
 end if;
 -- Both checkout and webhook use the same profile and order locks. Never create a second grant.
 if p_status='SUCCESS' then
  result:=public.cf_test_order(o.student,o.plan,'paid',o.id);
  if result->>'state' is distinct from 'paid' then raise exception 'Order requires review';end if;
 end if;
 insert into exam_private.cf_test_notifications(order_key,payment_id,outcome)
 values(o.id,p_payment,p_status) on conflict do nothing;
 insert into exam_private.cf_test_attempts as old_attempt(order_key,payment_id,status,attempted)
 values(o.id,p_payment,p_status,coalesce(p_time,now()))
 on conflict(order_key,payment_id) do update set status=excluded.status
 where old_attempt.status in ('PENDING','NOT_ATTEMPTED') or excluded.status='SUCCESS';
 return jsonb_build_object('state','recorded');
end $$;
revoke all on function public.cf_webhook_test(uuid,text,text,boolean,timestamptz) from public,anon,authenticated;
grant execute on function public.cf_webhook_test(uuid,text,text,boolean,timestamptz) to service_role;

create function public.cf_open_test_orders()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or public.exam_can_manage() is not true or not exists(select from public.student_profiles where id=u and account_status='active')
 then raise exception 'Active tester required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('plan',o.plan,'title',p.title,'amount',o.amount,
 'last',coalesce((select a.status from exam_private.cf_test_attempts a where a.order_key=o.id
   order by (a.status='SUCCESS') desc,a.attempted desc,a.payment_id desc limit 1),'UNKNOWN'))
 order by o.created desc) from exam_private.cf_test_orders o join exam_private.plans p on p.id=o.plan
 where o.student=u and o.state='open'),'[]'::jsonb);
end $$;
revoke all on function public.cf_open_test_orders() from public,anon,authenticated;
grant execute on function public.cf_open_test_orders() to authenticated;

commit;
