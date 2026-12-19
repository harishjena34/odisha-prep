-- Run once in the same Supabase project after Step 03. Grants no user access by default.
begin;
create schema if not exists exam_private;
revoke all on schema exam_private from public, anon, authenticated;
create table if not exists exam_private.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  approved_at timestamptz not null default now()
);
alter table exam_private.admin_users enable row level security;
revoke all on exam_private.admin_users from public, anon, authenticated;

create or replace function public.exam_admin_overview()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  summary jsonb;
begin
  if uid is null or not exists (
    select 1 from exam_private.admin_users a where a.user_id = uid
  ) or exists (
    select 1 from public.student_profiles s where s.id = uid and s.account_status='suspended'
  ) then
    raise exception 'Admin approval required' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'profiles', count(*),
    'active', count(*) filter (where account_status='active'),
    'suspended', count(*) filter (where account_status='suspended'),
    'opted_in', count(*) filter (where whatsapp_opt_in)
  ) into summary from public.student_profiles;
  return summary || jsonb_build_object('exams', (
    select coalesce(jsonb_agg(x order by x.total desc, x.exam), '[]'::jsonb)
    from (select coalesce(target_exam,'Not selected') as exam, count(*) as total
          from public.student_profiles group by 1) as x
  ));
end;
$$;
revoke all on function public.exam_admin_overview() from public, anon, authenticated;
grant execute on function public.exam_admin_overview() to authenticated;
commit;
