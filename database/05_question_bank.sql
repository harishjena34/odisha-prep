-- Run once after 04_exam_catalogue.sql. No changes to existing exams or profiles.
begin;
create table public.exam_questions (
 id uuid primary key default gen_random_uuid(),
 exam_id uuid not null references public.exam_catalogue(id) on delete restrict,
 subject text not null check (char_length(btrim(subject)) between 1 and 200),
 chapter text not null default '' check (char_length(chapter)<=150),
 language text not null check (language in ('Odia','English')),
 difficulty text not null check (difficulty in ('Easy','Medium','Hard')),
 question text not null check (char_length(btrim(question)) between 1 and 4000),
 options text[] not null check (array_ndims(options)=1 and array_lower(options,1)=1 and cardinality(options)=4),
 answer text not null check (answer in ('A','B','C','D')),
 explanation text not null default '' check (char_length(explanation)<=5000),
 archived boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index exam_question_unique on public.exam_questions
(exam_id,language,md5(btrim(subject)),md5(regexp_replace(btrim(question),'[[:space:]]+',' ','g')));
create index exam_question_history on public.exam_questions(exam_id,archived,created_at desc);
create function public.check_exam_question() returns trigger language plpgsql
set search_path='' as $$
begin
 if tg_op='INSERT' or new.subject is distinct from old.subject then
   if not exists(select 1 from public.exam_catalogue e where e.id=new.exam_id and new.subject=any(e.subjects)) then
     raise exception 'Choose a configured subject' using errcode='23514';
   end if;
 end if;
 if (select count(distinct btrim(x)) from unnest(new.options) x where char_length(btrim(x)) between 1 and 1200)<>4 then
   raise exception 'Four distinct choices required' using errcode='23514';
 end if;
 new.updated_at=clock_timestamp();
 return new;
end;
$$;
revoke all on function public.check_exam_question() from public,anon,authenticated;
create trigger exam_question_check before insert or update on public.exam_questions
 for each row execute function public.check_exam_question();
alter table public.exam_questions enable row level security;
revoke all on public.exam_questions from public,anon,authenticated;
grant select on public.exam_questions to authenticated;
grant insert (exam_id,subject,chapter,language,difficulty,question,options,answer,explanation),
 update(subject,chapter,language,difficulty,question,options,answer,explanation,archived)
 on public.exam_questions to authenticated;
create policy question_read on public.exam_questions for select to authenticated using ((select public.exam_can_manage()));
create policy question_add on public.exam_questions for insert to authenticated with check ((select public.exam_can_manage()));
create policy question_edit on public.exam_questions for update to authenticated
 using ((select public.exam_can_manage())) with check ((select public.exam_can_manage()));
commit;
