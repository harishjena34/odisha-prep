-- Run once after Step 6. Only test metadata is visible to ordinary visitors.
begin;
create table public.mock_tests (
 id uuid primary key default gen_random_uuid(),
 exam_id uuid not null references public.exam_catalogue(id) on delete restrict,
 title text not null check(char_length(btrim(title)) between 1 and 120),
 duration_minutes integer not null check(duration_minutes between 1 and 360),
 correct_points numeric(6,2) not null check(correct_points between 0.01 and 100),
 penalty numeric(6,2) not null check(penalty between 0 and 100),
 question_count integer not null check(question_count between 1 and 300),
 published boolean not null default false,
 revision int not null default 1,
 created_at timestamptz not null default now()
);
create unique index mock_test_name_idx on public.mock_tests(exam_id,lower(title));
alter table public.mock_tests enable row level security;
revoke all on public.mock_tests from public,anon,authenticated;
grant select on public.mock_tests to anon,authenticated;
create policy visible_tests on public.mock_tests for select to anon,authenticated
 using(published and exists (select 1 from public.exam_catalogue e where e.id=exam_id and e.published));
create policy admin_tests on public.mock_tests for select to authenticated using ((select public.exam_can_manage()));
create table public.mock_test_items (
 test_id uuid not null references public.mock_tests(id) on delete cascade,
 position integer not null,
 source_id uuid not null references public.exam_questions(id) on delete restrict,
 snapshot jsonb not null,
 primary key(test_id,position), unique(test_id,source_id)
);
alter table public.mock_test_items enable row level security;
revoke all on public.mock_test_items from public,anon,authenticated;
grant select on public.mock_test_items to authenticated;
create policy admin_test_items on public.mock_test_items for select to authenticated using ((select public.exam_can_manage()));

create function public.save_mock_draft(p_exam uuid,p_title text,p_minutes integer,p_correct numeric,p_penalty numeric,p_questions uuid[],p_id uuid default null,p_revision integer default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 target uuid;
 saved integer;
begin
 if not public.exam_can_manage() then raise exception 'Admin required' using errcode='42501'; end if;
 if coalesce(cardinality(p_questions),0) not between 1 and 300 or
   (select count(distinct k) from unnest(p_questions) k)<>cardinality(p_questions)
 then raise exception 'Select 1 to 300 distinct questions'; end if;
 if p_id is null then
  insert into public.mock_tests(exam_id,title,duration_minutes,correct_points,penalty,question_count)
  values(p_exam,btrim(p_title),p_minutes,p_correct,p_penalty,cardinality(p_questions)) returning id into target;
 else
  update public.mock_tests set title=btrim(p_title),duration_minutes=p_minutes,correct_points=p_correct,penalty=p_penalty,
  question_count=cardinality(p_questions),revision=revision+1
  where id=p_id and exam_id=p_exam and not published and revision=p_revision returning id into target;
  if target is null then raise exception 'Draft changed. Refresh first.'; end if;
  delete from public.mock_test_items where test_id=target;
 end if;
 insert into public.mock_test_items(test_id,position,source_id,snapshot)
 select target,s.ord,q.id,to_jsonb(q) from unnest(p_questions) with ordinality as s(qid,ord)
 join public.exam_questions q on q.id=s.qid and q.exam_id=p_exam and not q.archived;
 get diagnostics saved = row_count;
 if saved<>cardinality(p_questions) then raise exception 'Check exam and archived questions'; end if;
 return target;
end;
$$;
create function public.publish_mock(p_id uuid,p_revision integer,p_publish boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.exam_can_manage() then raise exception 'Admin required' using errcode='42501'; end if;
 if p_publish and not exists(select 1 from public.mock_tests t join public.exam_catalogue e on e.id=t.exam_id where t.id=p_id and e.published)
 then raise exception 'Publish the exam first.'; end if;
 if p_publish and exists(select 1 from public.mock_test_items i join public.exam_questions q on q.id=i.source_id where i.test_id=p_id and (q.archived or i.snapshot<>to_jsonb(q)))
 then raise exception 'Questions changed. Edit and save the draft again.';end if;
 update public.mock_tests set published=p_publish,revision=revision+1 where id=p_id and revision=p_revision and published<>p_publish;
 if not found then raise exception 'Test changed. Refresh first.'; end if;
end;
$$;
revoke all on function public.save_mock_draft(uuid,text,integer,numeric,numeric,uuid[],uuid,integer),public.publish_mock(uuid,integer,boolean) from public,anon,authenticated;
grant execute on function public.save_mock_draft(uuid,text,integer,numeric,numeric,uuid[],uuid,integer),public.publish_mock(uuid,integer,boolean) to authenticated;
commit;
