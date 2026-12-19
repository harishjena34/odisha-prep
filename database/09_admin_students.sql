-- Run once after 08_my_attempts.sql. No profile is changed by this installation.
begin;
create table exam_private.status_log(
 event_id uuid primary key default gen_random_uuid(),
 changed_at timestamptz not null default clock_timestamp(),
 actor uuid not null, student uuid not null,
 previous_status text not null, next_status text not null,
 reason text not null
);
alter table exam_private.status_log enable row level security;
revoke all on exam_private.status_log from public,anon,authenticated;

create function public.admin_students(p_search text default '',p_status text default 'all',p_page integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 term text:=lower(btrim(coalesce(p_search,'')));
 result jsonb;
begin
 if not public.exam_can_manage() then raise exception 'Admin required' using errcode='42501';end if;
 if p_page is null or p_page not between 0 and 1000000 or char_length(term)>120 or p_status is null or p_status not in ('all','active','suspended') then raise exception 'Invalid filter';end if;
 with visible as (
 select s.id,s.full_name,s.target_exam,s.district,s.account_status,s.created_at,
   exists(select 1 from exam_private.admin_users a where a.user_id=s.id) as protected_admin
 from public.student_profiles s
 where (p_status='all' or s.account_status=p_status) and
 (term='' or strpos(lower(s.full_name),term)>0 or strpos(lower(s.target_exam),term)>0
  or strpos(lower(s.district),term)>0 or strpos(s.id::text,term)>0 or strpos(s.mobile,term)>0)
 ), subset as (
 select * from visible order by created_at desc,id limit 10 offset p_page*10
 ), rows_with_counts as (
 select s.*,(select count(*) from exam_private.practice_attempts a where a.owner_id=s.id and a.finished_at is not null) as completed
 from subset s
 )
 select jsonb_build_object('total',(select count(*) from visible),
   'items',coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id),'[]'::jsonb))
 into result from rows_with_counts r;
 return result;
end;
$$;

create function public.admin_results(p_student uuid default null,p_search text default '',p_page integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 term text:=lower(btrim(coalesce(p_search,'')));
 result jsonb;
 profile jsonb;
begin
 if not public.exam_can_manage() then raise exception 'Admin required' using errcode='42501';end if;
 if p_page is null or p_page not between 0 and 1000000 or char_length(term)>120 then raise exception 'Invalid filter';end if;
 if p_student is not null then
  select jsonb_build_object('id',s.id,'full_name',s.full_name,'mobile',s.mobile,'district',s.district,
   'target_exam',s.target_exam,'preferred_language',s.preferred_language,'whatsapp_opt_in',s.whatsapp_opt_in,
   'account_status',s.account_status,'updated_at',s.updated_at,
   'protected_admin',exists(select 1 from exam_private.admin_users a where a.user_id=s.id))
  into profile from public.student_profiles s where s.id=p_student;
  if not found then raise exception 'Profile unavailable';end if;
 end if;
 with filtered as (
 select a.id,a.title,a.started_at,a.finished_at,a.deadline,a.right_count,a.wrong_count,a.score,
 jsonb_array_length(a.paper) as question_count,a.points*jsonb_array_length(a.paper) as max_score,
 s.full_name,s.id as student_id
 from exam_private.practice_attempts a join public.student_profiles s on s.id=a.owner_id
 where (p_student is null or s.id=p_student) and
 (term='' or strpos(lower(a.title),term)>0 or strpos(lower(s.full_name),term)>0)
 ), paged as (
 select *,case when finished_at is null then case when deadline<=now() then 'Awaiting grading' else 'In progress' end
 when finished_at=deadline then 'Time expired' else 'Submitted' end as state
 from filtered order by started_at desc,id desc limit 10 offset p_page*10
 )
 select jsonb_build_object('profile',profile,'total',count(*),'completed',count(finished_at),
 'accuracy',round(100.0*sum(right_count)/nullif(sum(right_count+wrong_count),0),1),
 'items',(select coalesce(jsonb_agg(to_jsonb(x) order by x.started_at desc,x.id desc),'[]'::jsonb) from paged x))
 into result from filtered;
 return result;
end;
$$;

create function public.admin_student_status(p_student uuid,p_version timestamptz,p_status text,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare
 prior public.student_profiles%rowtype;
begin
 if not public.exam_can_manage() then raise exception 'Admin required' using errcode='42501';end if;
 if p_student=auth.uid() or exists(select 1 from exam_private.admin_users where user_id=p_student)
 then raise exception 'Admin accounts are protected.' using errcode='42501';end if;
 if p_status is null or p_status not in ('active','suspended') or coalesce(char_length(btrim(p_reason)),0) not between 3 and 250
 then raise exception 'Enter a reason of 3 to 250 characters.';end if;
 select * into prior from public.student_profiles where id=p_student for update;
 if not found or prior.updated_at is distinct from p_version or prior.account_status=p_status
 then raise exception 'Profile changed. Refresh and check the status.';end if;
 update public.student_profiles set account_status=p_status where id=p_student;
 insert into exam_private.status_log(actor,student,previous_status,next_status,reason)
 values(auth.uid(),p_student,prior.account_status,p_status,btrim(p_reason));
end;
$$;
revoke all on function public.admin_students(text,text,integer),public.admin_results(uuid,text,integer),
 public.admin_student_status(uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.admin_students(text,text,integer),public.admin_results(uuid,text,integer),
 public.admin_student_status(uuid,timestamptz,text,text) to authenticated;
commit;
