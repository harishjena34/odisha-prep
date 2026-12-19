-- Run once after 09_admin_students.sql.
begin;
alter table public.mock_tests add column requires_access boolean not null default false;
alter table public.mock_tests alter column requires_access set default true;

create table exam_private.plans (
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(title) between 2 and 80),
 rupees int not null check(rupees between 1 and 100000),
 months int not null check(months in (0,1,3,12)), -- zero = series
 tests uuid[] not null,
 visible boolean not null default false,
 created_at timestamptz not null default now(),
 check ((months=0 and cardinality(tests) between 1 and 300) or (months>0 and cardinality(tests)=0))
);
create table exam_private.plan_requests (
 id uuid primary key default gen_random_uuid(),
 student uuid not null references auth.users on delete cascade,
 plan uuid not null references exam_private.plans,
 state text not null default 'pending' check(state in ('pending','active','declined')),
 requested timestamptz not null default now(),
 reviewer uuid, reviewed timestamptz, expires timestamptz
);
create unique index pending_plan on exam_private.plan_requests(student,plan) where state='pending';
create index student_access on exam_private.plan_requests(student,state);
alter table exam_private.plans enable row level security;
alter table exam_private.plan_requests enable row level security;
revoke all on exam_private.plans,exam_private.plan_requests from public,anon,authenticated;

create function exam_private.check_plan() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (select requires_access from public.mock_tests where id=new.test_id)
 and not exists(select from exam_private.plan_requests r join exam_private.plans p on p.id=r.plan
  where r.student=new.owner_id and r.state='active' and
  ((p.months>0 and r.expires>clock_timestamp()) or (p.months=0 and new.test_id=any(p.tests)))) then
  raise exception 'Locked. Request a test series or pass under Plans & access.';
 end if;
 return new;
end $$;
revoke all on function exam_private.check_plan() from public,anon,authenticated;
create trigger enforce_plan before insert on exam_private.practice_attempts for each row execute function exam_private.check_plan();

create function public.plan_action(p_action text,p_id uuid default null,p_title text default null,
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
   where t.id=any(item.tests) and t.published and e.published and t.requires_access)<>cardinality(item.tests)
  then raise exception 'Series needs distinct, published paid tests. Refresh the list.'; end if;
 if p_action in ('show','request','approve') and item.months>0 and not exists(
  select from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id where t.published and e.published and t.requires_access)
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
 'tests',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',e.name||' · '||t.title,'paid',t.requires_access,
 'live',t.published and e.published) order by e.name,t.title) from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id
 where management or (t.published and e.published)),'[]'),
 'plans',coalesce((select jsonb_agg(p order by p.created_at desc) from exam_private.plans p where management or (p.visible and
 exists(select from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id where t.published and e.published and t.requires_access)
 and cardinality(p.tests)=(select count(*) from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id where t.id=any(p.tests) and t.published and e.published and t.requires_access))),'[]'),
 'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'plan',r.plan,'title',p.title,'rupees',p.rupees,'months',p.months,
 'student',r.student,'name',s.full_name,'requested',r.requested,'expires',r.expires,'tests',p.tests,
 'state',case when r.state='active' and r.expires<=now() then 'expired' else r.state end)
 order by (r.state='pending') desc,r.requested desc)
 from exam_private.plan_requests r join exam_private.plans p on p.id=r.plan left join public.student_profiles s on s.id=r.student
 where management or r.student=u),'[]'));
end $$;
revoke all on function public.plan_action(text,uuid,text,int,int,uuid[]) from public,anon,authenticated;
grant execute on function public.plan_action(text,uuid,text,int,int,uuid[]) to authenticated;
commit;
