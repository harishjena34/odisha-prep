-- Step 8. Free practice only. Run once after 06_mock_tests.sql.
begin;
create table exam_private.practice_attempts (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 test_id uuid not null references public.mock_tests(id) on delete restrict,
 revision int not null, title text not null,
 started_at timestamptz not null, deadline timestamptz not null, finished_at timestamptz,
 points numeric not null, penalty numeric not null, paper jsonb not null,
 responses jsonb not null default '{}', flags jsonb not null default '{}',
 score numeric, right_count int, wrong_count int
);
create unique index practice_open on exam_private.practice_attempts(owner_id,test_id) where finished_at is null;
create index practice_latest on exam_private.practice_attempts(owner_id,test_id,started_at desc);
alter table exam_private.practice_attempts enable row level security;
revoke all on exam_private.practice_attempts from public,anon,authenticated;

create function public.practice_action(p_test uuid,p_action text,p_attempt uuid default null,
 p_index integer default null,p_choice text default null,p_flag boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 a exam_private.practice_attempts%rowtype;
 t public.mock_tests%rowtype;
 stamp timestamptz;
 sheet jsonb;
 n integer;
 good integer;
 bad integer;
 result jsonb;
begin
 if uid is null or not exists(select 1 from public.student_profiles where id=uid and account_status='active') then
   raise exception 'Complete your profile with an active account first.' using errcode='42501';
 end if;
 if p_action is null or p_action not in ('status','begin','retry','answer','flag','finish') then raise exception 'Invalid action';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||p_test::text,0));
 select * into a from exam_private.practice_attempts where owner_id=uid and test_id=p_test order by started_at desc limit 1 for update;
 stamp:=clock_timestamp();
 if p_action in ('answer','flag','finish','retry') and (a.id is null or a.id is distinct from p_attempt) then
   raise exception 'Attempt changed. Reopen this test.';
 end if;
 if p_action='retry' and a.finished_at is null then raise exception 'Finish your current attempt first.';end if;
 if (p_action='begin' and a.id is null) or p_action='retry' then
   select m.* into t from public.mock_tests m join public.exam_catalogue e on e.id=m.exam_id
     where m.id=p_test and m.published and e.published for share of m,e;
   if not found then raise exception 'This test is not published.';end if;
   select jsonb_agg(i.snapshot order by i.position) into sheet from public.mock_test_items i where i.test_id=t.id;
   if coalesce(jsonb_array_length(sheet),0)<>t.question_count then raise exception 'Test not ready.';end if;
   stamp:=clock_timestamp();
   insert into exam_private.practice_attempts(owner_id,test_id,revision,title,started_at,deadline,points,penalty,paper)
   values(uid,t.id,t.revision,t.title,stamp,stamp+make_interval(mins=>t.duration_minutes),t.correct_points,t.penalty,sheet) returning * into a;
 end if;
 if a.id is null then return jsonb_build_object('state','new');end if;
 n:=jsonb_array_length(a.paper);
 if a.finished_at is null and stamp<a.deadline and p_action in ('answer','flag') then
   if p_index is null or p_index<0 or p_index>=n then raise exception 'Invalid question';end if;
   if p_action='answer' then
     if p_choice is not null and p_choice not in ('A','B','C','D') then raise exception 'Invalid answer';end if;
     a.responses:=case when p_choice is null then a.responses-p_index::text else a.responses||jsonb_build_object(p_index::text,p_choice) end;
   else
     a.flags:=case when p_flag then a.flags||jsonb_build_object(p_index::text,true) else a.flags-p_index::text end;
   end if;
   update exam_private.practice_attempts set responses=a.responses, flags=a.flags where id=a.id;
 end if;
 if a.finished_at is null and (p_action='finish' or stamp>=a.deadline) then
   select count(*) filter(where a.responses->>((pos-1)::text)=q->>'answer'),
          count(*) filter(where a.responses->>((pos-1)::text)<>q->>'answer')
   into good,bad from jsonb_array_elements(a.paper) with ordinality as item(q,pos);
   update exam_private.practice_attempts set finished_at=least(stamp,a.deadline),right_count=good,wrong_count=bad,
     score=good*a.points-bad*a.penalty where id=a.id returning * into a;
 end if;
 result:=jsonb_build_object('id',a.id,'title',a.title,'points',a.points,'penalty',a.penalty,
    'answers',a.responses,'flags',a.flags,'remaining_ms',greatest(0,ceil(extract(epoch from a.deadline-clock_timestamp())*1000)));
 if a.finished_at is not null then
   return result||jsonb_build_object('state','finished','score',a.score,'correct',a.right_count,'wrong',a.wrong_count,
       'expired',a.finished_at>=a.deadline,'questions',a.paper);
 end if;
 if p_action in ('answer','flag') then return result||jsonb_build_object('state','running');end if;
 select jsonb_agg(jsonb_build_object('question',q->'question','options',q->'options','subject',q->'subject') order by pos)
 into sheet from jsonb_array_elements(a.paper) with ordinality as item(q,pos);
 return result||jsonb_build_object('state','running','questions',sheet);
end;
$$;
revoke all on function public.practice_action(uuid,text,uuid,integer,text,boolean) from public,anon,authenticated;
grant execute on function public.practice_action(uuid,text,uuid,integer,text,boolean) to authenticated;
commit;
