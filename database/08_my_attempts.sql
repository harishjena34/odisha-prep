-- Run once after 07_practice_attempts.sql. Uses the existing student history.
begin;
create index practice_history_owner on exam_private.practice_attempts(owner_id,started_at desc,id desc);

create function public.my_practice_history(p_page integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  summary jsonb;
  items jsonb;
  expired_test uuid;
begin
  if uid is null or not exists(select 1 from public.student_profiles where id=uid and account_status='active') then
    raise exception 'Active profile required' using errcode='42501';
  end if;
  if p_page is null or p_page<0 or p_page>1000000 then raise exception 'Invalid page';end if;

  -- Finalize this student's expired attempts with the existing server scoring rules.
  for expired_test in select test_id from exam_private.practice_attempts
    where owner_id=uid and finished_at is null and deadline<=clock_timestamp() order by test_id
  loop
    perform public.practice_action(expired_test,'status');
  end loop;

  select jsonb_build_object(
   'total',count(*),
   'completed',count(finished_at),
   'accuracy',round(100.0*sum(right_count)/nullif(sum(right_count+wrong_count),0),1)
  ) into summary from exam_private.practice_attempts where owner_id=uid;
  select coalesce(jsonb_agg(to_jsonb(row_data) order by row_data.started_at desc,row_data.id desc),'[]'::jsonb)
  into items from (
    select a.id,a.test_id,a.title,a.started_at,a.finished_at,a.deadline,
      a.points,a.penalty,a.score,a.right_count,a.wrong_count,
      jsonb_array_length(a.paper) as question_count,
      a.points*jsonb_array_length(a.paper) as max_score,
      (a.finished_at=a.deadline) as expired
    from exam_private.practice_attempts a where a.owner_id=uid
    order by a.started_at desc,a.id desc limit 10 offset p_page*10
  ) as row_data;
  return summary||jsonb_build_object('items',items);
end;
$$;

create function public.my_practice_review(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  result jsonb;
begin
  if uid is null or not exists(select 1 from public.student_profiles where id=uid and account_status='active') then
    raise exception 'Active profile required' using errcode='42501';
  end if;
  select jsonb_build_object('id',a.id,'answers',a.responses,'questions',
    (select jsonb_agg(jsonb_build_object(
      'question',q->'question','options',q->'options','answer',q->'answer',
      'subject',q->'subject','explanation',q->'explanation') order by pos)
     from jsonb_array_elements(a.paper) with ordinality as x(q,pos)))
  into result from exam_private.practice_attempts a
  where a.id=p_attempt and a.owner_id=uid and a.finished_at is not null;
  if result is null then raise exception 'Review unavailable' using errcode='42501';end if;
  return result;
end;
$$;
revoke all on function public.my_practice_history(integer),public.my_practice_review(uuid) from public,anon,authenticated;
grant execute on function public.my_practice_history(integer),public.my_practice_review(uuid) to authenticated;
commit;
