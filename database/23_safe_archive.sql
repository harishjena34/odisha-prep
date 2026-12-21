-- Run once after 19. No existing records are archived or deleted by installation.
begin;
alter table public.exam_catalogue add column archived_at timestamptz;
alter table public.mock_tests add column archived_at timestamptz;
alter table exam_private.plans add column archived_at timestamptz,
 add constraint archived_off_sale check(archived_at is null or not visible);
create index mock_source_lookup on public.mock_test_items(source_id);
create index attempts_by_test on exam_private.practice_attempts(test_id);
create index series_members on exam_private.plans using gin(tests);
alter policy catalogue_public on public.exam_catalogue using(published and archived_at is null);
alter policy visible_tests on public.mock_tests using(published and archived_at is null and exists
 (select from public.exam_catalogue e where e.id=exam_id and e.published and e.archived_at is null));

-- A series grants its named tests. A pass covers tests retired during the pass,
-- never previously retired tests. Unfinished papers are resumable separately.
create function exam_private.retained(p_user uuid,p_test uuid,cutoff timestamptz)
returns boolean language sql stable set search_path='' as $$
 select exists(select from exam_private.plan_requests r join exam_private.plans p on p.id=r.plan
 where r.student=p_user and r.state='active' and
 (p_test=any(p.tests) or (p.months>0 and r.expires>now() and r.requested<=cutoff)))
$$;
revoke all on function exam_private.retained(uuid,uuid,timestamptz) from public,anon,authenticated;

create or replace function exam_private.check_plan() returns trigger language plpgsql security definer set search_path='' as $$
declare cutoff timestamptz; paid boolean;
begin
 select least(t.archived_at,e.archived_at),t.requires_access into cutoff,paid
 from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id where t.id=new.test_id;
 if cutoff is not null and not exam_private.retained(new.owner_id,new.test_id,cutoff)
 then raise exception 'Archived. No new attempts available.'; end if;
 if paid and not exam_private.retained(new.owner_id,new.test_id,'infinity')
 then raise exception 'Locked. Request a test series or pass under Plans & access.'; end if;
 return new;
end $$;

-- Protect against stale edit forms and direct calls to old publishing controls.
create function exam_private.guard_content() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='exam_catalogue' then
  if old.archived_at is not null and new.archived_at is not null then raise exception 'Restore this exam before editing.'; end if;
  if old.published and not new.published and exists(select from public.mock_tests where exam_id=old.id and published)
  then raise exception 'Archive this exam to keep published tests accessible.'; end if;
 else
  if exists(select from public.exam_catalogue where id=new.exam_id and archived_at is not null)
  then raise exception 'Restore the exam first.'; end if;
  if tg_op='UPDATE' then
   if old.archived_at is not null and new.archived_at is not null then raise exception 'Restore this test first.'; end if;
   if old.published and old.requires_access and not new.requires_access and exists(
    select from exam_private.plans p where p.months>0 and (
     exists(select from exam_private.plan_requests r where r.plan=p.id and (r.state='pending' or (r.state='active' and r.expires>now())))
     or exists(select from exam_private.rzp_test_orders o where o.plan=p.id and o.state='open')))
   then raise exception 'Pass holders depend on this test. Archive it or create a separate demo.'; end if;
   if old.published and not new.published and (
    exists(select from exam_private.practice_attempts where test_id=old.id)
    or exists(select from exam_private.plans where old.id=any(tests) or (old.requires_access and months>0)))
   then raise exception 'This test has attempts or plan coverage. Use Archive.'; end if;
  end if;
 end if;
 return new;
end $$;
revoke all on function exam_private.guard_content() from public,anon,authenticated;
create trigger guard_exam before update on public.exam_catalogue for each row execute function exam_private.guard_content();
create trigger guard_mock before insert or update on public.mock_tests for each row execute function exam_private.guard_content();

-- Return the same explanation in the admin list and under lock before deletion.
create function exam_private.delete_reason(k text,x uuid) returns text language plpgsql stable set search_path='' as $$
begin
 if k='exam' then
  if exists(select from public.mock_tests where exam_id=x) then return 'Linked mock tests. Restore the exam to manage them.'; end if;
  if exists(select from public.exam_questions where exam_id=x) then return 'Linked questions. Restore the exam to manage them.'; end if;
 elsif k='question' then
  if exists(select from public.mock_test_items where source_id=x) then return 'Used in a mock test.'; end if;
 elsif k='mock' then
  if exists(select from exam_private.practice_attempts where test_id=x) then return 'Student attempts exist.'; end if;
  if exists(select from exam_private.plans where tests @> array[x]) then return 'Included in a test series.'; end if;
  if exists(select from public.mock_tests t where t.id=x and t.requires_access and t.published)
   and exists(select from exam_private.plans where months>0) then return 'Covered by an all-test pass.'; end if;
 elsif k='plan' then
  if exists(select from exam_private.rzp_test_orders where plan=x) then return 'Payment orders exist.'; end if;
  if exists(select from exam_private.plan_requests where plan=x) then return 'Access requests or grants exist.'; end if;
  if to_regclass('exam_private.cf_test_orders') is not null then
   if exists(select from exam_private.cf_test_orders where plan=x) then return 'Legacy orders exist.'; end if;
  end if;
 end if;
 return null;
end $$;
revoke all on function exam_private.delete_reason(text,uuid) from public,anon,authenticated;

create function public.manage_content(p_kind text,p_action text,p_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 x uuid; reason text; stamp timestamptz; was_archived boolean; blockers jsonb:='{}';
begin
 if public.exam_can_manage() is not true then raise exception 'Administrator required.' using errcode='42501'; end if;
 if p_kind is null or p_kind not in ('exam','mock','plan','question') or p_action is null
 or p_action not in ('archive','restore','delete','check')
 or coalesce(cardinality(p_ids),0) not between 1 and 1000
 or cardinality(p_ids)<>(select count(distinct v) from unnest(p_ids) v)
 or (p_action<>'check' and cardinality(p_ids)>case when p_kind='question' then 20 else 1 end)
 then raise exception 'Invalid selection.'; end if;
 if p_action='check' then
  foreach x in array p_ids loop
   reason:=exam_private.delete_reason(p_kind,x);
   if reason is not null then blockers:=blockers||jsonb_build_object(x::text,reason); end if;
  end loop;
  return blockers;
 end if;
 -- Series membership is a UUID array, so serialize with plan creation too.
 if p_kind in ('mock','exam','plan') then
  lock table exam_private.plans in share row exclusive mode;
 end if;
 stamp:=case when p_action='archive' then clock_timestamp() end;
 for x in select unnest(p_ids) order by 1 loop
  if p_kind='exam' then select archived_at is not null into was_archived from public.exam_catalogue where id=x for update;
  elsif p_kind='mock' then select archived_at is not null into was_archived from public.mock_tests where id=x for update;
  elsif p_kind='plan' then select archived_at is not null into was_archived from exam_private.plans where id=x for update;
  else select archived into was_archived from public.exam_questions where id=x for update;
  end if;
  if was_archived is distinct from (p_action<>'archive') then raise exception 'Item changed. Refresh first.'; end if;
  if p_action='delete' then
   reason:=exam_private.delete_reason(p_kind,x);
   if reason is not null then raise exception 'Cannot delete. %',reason; end if;
   if p_kind='exam' then delete from public.exam_catalogue where id=x;
   elsif p_kind='mock' then delete from public.mock_tests where id=x;
   elsif p_kind='plan' then delete from exam_private.plans where id=x;
   else delete from public.exam_questions where id=x;
   end if;
  elsif p_kind='question' then update public.exam_questions set archived=(stamp is not null) where id=x;
  elsif p_kind='plan' then
   update exam_private.plans set archived_at=stamp,visible=false where id=x;
  elsif p_kind='exam' then update public.exam_catalogue set archived_at=stamp where id=x;
  else update public.mock_tests set archived_at=stamp where id=x;
  end if;
 end loop;
 return jsonb_build_object('changed',cardinality(p_ids));
end $$;
revoke all on function public.manage_content(text,text,uuid[]) from public,anon,authenticated;
grant execute on function public.manage_content(text,text,uuid[]) to authenticated;
-- Offer eligibility excludes retired papers, even in direct checkout calls.
create or replace function public.plan_action(p_action text,p_id uuid default null,p_title text default null,
 p_rupees int default null,p_months int default null,p_tests uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Kolkata' as $$
declare
 u uuid:=auth.uid();
 management boolean:=p_action not in ('browse','request');
 target uuid;
 item exam_private.plans%rowtype;
begin
 if u is null or p_action is null then raise exception 'Sign in first.' using errcode='42501'; end if;
 if management and public.exam_can_manage() is not true then raise exception 'Administrator required.' using errcode='42501'; end if;
 if p_action in ('free','paid') then
  update public.mock_tests set requires_access=(p_action='paid') where id=p_id;
  if not found then raise exception 'Test missing.'; end if;
 elsif p_action='create' then
  if p_title is null or length(btrim(p_title)) not between 2 and 80 or p_rupees is null or p_rupees not between 1 and 100000
    or p_months is null or p_months not in (0,1,3,12) or p_tests is null
    or (p_months=0 and cardinality(p_tests) not between 1 and 300) or (p_months>0 and cardinality(p_tests)>0)
    then raise exception 'Check title, price, duration and selected tests.'; end if;
  insert into exam_private.plans(title,rupees,months,tests) values(btrim(p_title),p_rupees,p_months,p_tests) returning * into item;
 elsif p_action in ('show','hide','request','approve','decline') then
  if p_action in ('approve','decline') then
   select student,plan into target,p_id from exam_private.plan_requests where id=p_id and state='pending' for update;
   if not found then raise exception 'Request already handled. Refresh.'; end if;
  end if;
  select * into item from exam_private.plans where id=p_id for update;
  if not found then raise exception 'Plan missing.'; end if;
  if item.archived_at is not null and p_action in ('show','hide','request') then raise exception 'Plan archived.'; end if;
  if p_action in ('show','hide') then
   update exam_private.plans set visible=(p_action='show') where id=p_id;
  elsif p_action='request' then
   if not item.visible then raise exception 'Plan unavailable.'; end if;
   target:=u;
  end if;
 elsif p_action not in ('browse','manage') then raise exception 'Unsupported action.';
 end if;
 if p_action in ('create','show','request','approve') and item.months=0 and
  (select count(*) from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id
   where t.id=any(item.tests) and t.published and e.published and (p_action='approve' or (t.archived_at is null and e.archived_at is null)) and t.requires_access)<>cardinality(item.tests)
  then raise exception 'Series needs distinct, published paid tests. Refresh the list.'; end if;
 if p_action in ('show','request','approve') and item.months>0 and not exists(
  select from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id where t.published and e.published and t.archived_at is null and e.archived_at is null and t.requires_access)
  then raise exception 'No published paid tests available.'; end if;
 if p_action in ('request','approve') then
  perform 1 from public.student_profiles where id=target and account_status='active' for update;
  if not found then raise exception 'An active, complete student profile is required.'; end if;
  if exists(select from exam_private.plan_requests r join exam_private.plans p on p.id=r.plan
   where r.student=target and (r.plan=item.id or (item.months>0 and p.months>0))
   and ((r.state='active' and (r.expires is null or r.expires>clock_timestamp())) or (p_action='request' and r.state='pending')))
  then raise exception 'Already active or pending. Refresh your plans.'; end if;
 end if;
 if p_action='request' then
  insert into exam_private.plan_requests(student,plan) values(u,item.id);
 elsif p_action in ('approve','decline') then
  update exam_private.plan_requests set reviewer=u, reviewed=clock_timestamp(),
   state=case when p_action='approve' then 'active' else 'declined' end,
   expires=case when p_action='approve' and item.months>0 then clock_timestamp()+make_interval(months=>item.months) end
  where student=target and plan=item.id and state='pending';
 end if;
 return jsonb_build_object(
 'retained',case when management then '[]'::jsonb else coalesce((
 select jsonb_agg(jsonb_build_object('id',t.id,'title',e.name||' · '||t.title,
 'duration_minutes',t.duration_minutes,'question_count',t.question_count,'correct_points',t.correct_points,'penalty',t.penalty)
 order by e.name,t.title) from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id
 where t.published and e.published and (t.archived_at is not null or e.archived_at is not null)
 and (exam_private.retained(u,t.id,least(t.archived_at,e.archived_at)) or exists(
 select from exam_private.practice_attempts a where a.owner_id=u and a.test_id=t.id and a.finished_at is null))
 ),'[]'::jsonb) end,
 'tests',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',e.name||' · '||t.title,'paid',t.requires_access,
 'live',t.published and e.published and t.archived_at is null and e.archived_at is null) order by e.name,t.title) from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id
 where (t.archived_at is null and e.archived_at is null) and (management or (t.published and e.published))),'[]'),
 'plans',coalesce((select jsonb_agg(p order by p.created_at desc) from exam_private.plans p where management or (p.visible and
 exists(select from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id where t.published and e.published and t.archived_at is null and e.archived_at is null and t.requires_access)
 and cardinality(p.tests)=(select count(*) from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id where t.id=any(p.tests) and t.published and e.published and t.archived_at is null and e.archived_at is null and t.requires_access))),'[]'),
 'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'plan',r.plan,'title',p.title,'rupees',p.rupees,'months',p.months,
 'student',r.student,'name',s.full_name,'requested',r.requested,'expires',r.expires,'tests',p.tests,
 'state',case when r.state='active' and r.expires<=now() then 'expired' else r.state end)
 order by (r.state='pending') desc,r.requested desc)
 from exam_private.plan_requests r join exam_private.plans p on p.id=r.plan left join public.student_profiles s on s.id=r.student
 where management or r.student=u),'[]'));
end $$;

create or replace function public.public_pricing()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with paid as (
    select t.id, e.name || ' · ' || t.title as label
    from public.mock_tests t
    join public.exam_catalogue e on e.id = t.exam_id
    where t.published and e.published and t.archived_at is null and e.archived_at is null and t.requires_access
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'title', p.title, 'rupees', p.rupees, 'months', p.months,
    'tests', coalesce(included.labels, '[]'::jsonb)
  ) order by p.created_at desc, p.id), '[]'::jsonb)
  from exam_private.plans p
  cross join lateral (
    select count(*) as matched, jsonb_agg(label order by label) as labels
    from paid where id = any(p.tests)
  ) included
  where p.visible and exists (select 1 from paid)
    and included.matched = cardinality(p.tests);
$$;
create or replace function public.rzp_test_order(p_student uuid,p_plan uuid,p_step text,p_order text,p_payment text,p_amount int)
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
 -- Keep reconciliation available for an existing verified order after retirement.
 if p_step in ('start','bind') then
  if not item.visible or (item.months=0 and cardinality(item.tests)<>(select count(*) from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id
    where t.id=any(item.tests) and t.requires_access and t.published and e.published and t.archived_at is null and e.archived_at is null))
    or (item.months>0 and not exists(select from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id where t.requires_access and t.published and e.published and t.archived_at is null and e.archived_at is null))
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
  insert into exam_private.plan_requests(student,plan,state,requested,reviewed,expires)
  values(p_student,p_plan,'active',ord.created,stamp,case when item.months>0 then stamp+make_interval(months=>item.months) end)
  returning id into grant_key;
  update exam_private.rzp_test_orders set state='paid',payment=p_payment,verified=stamp,grant_id=grant_key where id=ord.id;
  return jsonb_build_object('state','paid');
 end if;
 return jsonb_build_object('state','open','id',ord.id,'amount',ord.amount);
end $$;
notify pgrst, 'reload schema';
commit;
