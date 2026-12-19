-- Step 15. Install once in your Step 14 project.
begin;
create index practice_rank_edition on exam_private.practice_attempts(test_id,revision,owner_id,score desc)
 where finished_at is not null;
create function public.my_performance(p_test uuid default null,p_revision integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 expired uuid;
 result jsonb;
begin
 if u is null or not exists(select from public.student_profiles where id=u and account_status='active')
 then raise exception 'Active profile required' using errcode='42501'; end if;
 if (p_test is null)<>(p_revision is null) then raise exception 'Choose a test version.';end if;

 -- Grade only this user's expired attempts, using the existing scoring function.
 for expired in select test_id from exam_private.practice_attempts
  where owner_id=u and finished_at is null and deadline<=clock_timestamp() order by test_id
 loop
  perform public.practice_action(expired,'status');
 end loop;

 with mine as materialized (
  select id,test_id,revision,title,finished_at,score,right_count,wrong_count,
   jsonb_array_length(paper) as questions,points*jsonb_array_length(paper) as maximum,
   greatest(0,extract(epoch from (least(deadline,finished_at)-started_at))) as seconds,
   finished_at>=deadline as timed_out
  from exam_private.practice_attempts where owner_id=u and finished_at is not null
 ), editions as (
  select m.test_id,m.revision,(array_agg(m.title order by m.finished_at desc,m.id desc))[1] as title,
    max(m.finished_at) as latest, max(m.score) as best, count(*) as attempts
  from mine m group by m.test_id,m.revision
 ), chosen as (
  select * from mine where p_test is null or (test_id=p_test and revision=p_revision)
 ), focus as (
  select * from editions where p_test is null or (test_id=p_test and revision=p_revision)
  order by latest desc,test_id,revision desc limit 1
 ), peers as (
  select a.owner_id,max(a.score) as best from focus f join exam_private.practice_attempts a
   on a.test_id=f.test_id and a.revision=f.revision
  join public.student_profiles s on s.id=a.owner_id and s.account_status='active'
  where a.finished_at is not null group by a.owner_id
 ), subject_counts as (
  select coalesce(nullif(btrim(q->>'subject'),''),'Other') as subject,
   count(*) as questions,count(*) filter(where choice=q->>'answer') as correct,
   count(*) filter(where choice<>q->>'answer') as wrong,count(*) filter(where choice is null) as skipped
  from chosen c join exam_private.practice_attempts a on a.id=c.id and a.owner_id=u
  cross join lateral jsonb_array_elements(a.paper) with ordinality x(q,pos)
  cross join lateral (select a.responses->>((pos-1)::text) as choice) z
  group by 1
 ), subjects as (
  select sc.*,round(100.0*correct/nullif(correct+wrong,0),1) as accuracy from subject_counts sc
 ), recent as (
  select title,finished_at,score,maximum,round(100.0*score/nullif(maximum,0),1) as pct,
   round(seconds) as seconds,id from chosen order by finished_at desc,id desc limit 10
 )
 select jsonb_build_object(
   'tests',(select count(distinct test_id) from chosen),
   'attempts',count(*),'correct',coalesce(sum(right_count),0),'wrong',coalesce(sum(wrong_count),0),
   'skipped',coalesce(sum(questions-right_count-wrong_count),0),
   'accuracy',round(100.0*sum(right_count)/nullif(sum(right_count+wrong_count),0),1),
   'avg_pct',round(avg(100.0*score/nullif(maximum,0)),1),'avg_marks',round(avg(score),2),
   'total_seconds',coalesce(round(sum(seconds)),0),'avg_seconds',round(avg(seconds)),
   'timeouts',count(*) filter(where timed_out),
   'editions',coalesce((select jsonb_agg(to_jsonb(e) order by latest desc,test_id,revision desc) from editions e),'[]'::jsonb),
   'subjects',coalesce((select jsonb_agg(to_jsonb(t) order by accuracy desc nulls last,questions desc,subject) from subjects t),'[]'::jsonb),
   'recent',coalesce((select jsonb_agg(to_jsonb(t)-'id' order by finished_at,id) from recent t),'[]'::jsonb),
   'ranking',(select jsonb_build_object('title',f.title,'revision',f.revision,'best',f.best,
     'size',count(*),'position',1+count(*) filter(where peers.best>f.best),
     'percentile',case when count(*)>1 then round(100.0*count(*) filter(where peers.best<f.best)/count(*),1) end)
    from focus f cross join peers group by f.title,f.revision,f.best)
 ) into result from chosen;
 return result;
end $$;
revoke all on function public.my_performance(uuid,integer) from public,anon,authenticated;
grant execute on function public.my_performance(uuid,integer) to authenticated;
commit;
