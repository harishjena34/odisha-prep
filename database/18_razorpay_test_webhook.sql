-- Test mode only. Install after 17_razorpay_only.sql.
begin;
create or replace function public.rzp_test_capture(p_order text,p_payment text,p_paise bigint)
returns text language plpgsql security definer set search_path='' as $$
declare
  o exam_private.rzp_test_orders%rowtype;
  result jsonb;
begin
  -- Keep the existing settlement RPC's lock order (plan, profile, order).
  select * into o from exam_private.rzp_test_orders where id=p_order;
  if not found then return 'ignored'; end if;
  if p_payment is null or p_payment !~ '^pay_[A-Za-z0-9]+$'
     or p_paise is distinct from o.amount::bigint * 100 then
    raise exception 'Invalid capture';
  end if;
  if o.state='open' then
    result:=public.rzp_test_order(o.student,o.plan,'paid',o.id,p_payment,o.amount);
  end if;
  -- Checkout and repeated deliveries must all refer to the same payment.
  if not exists(select from exam_private.rzp_test_orders where id=p_order
    and state='paid' and payment=p_payment and grant_id is not null)
  then raise exception 'Capture conflict'; end if;
  return 'paid';
end $$;
revoke all on function public.rzp_test_capture(text,text,bigint) from public,anon,authenticated;
grant execute on function public.rzp_test_capture(text,text,bigint) to service_role;
commit;
