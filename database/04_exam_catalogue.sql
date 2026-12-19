-- Run once after 02_admin_dashboard.sql and 03_approve_admin.sql
begin;
create function public.exam_can_manage()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select from exam_private.admin_users where user_id=auth.uid())
    and not exists(select from public.student_profiles where id=auth.uid() and account_status='suspended');
$$;
revoke all on function public.exam_can_manage() from public, anon, authenticated;
grant execute on function public.exam_can_manage() to authenticated;
create table public.exam_catalogue (
 id uuid primary key default gen_random_uuid(),
 name text not null check (name=btrim(name) and char_length(name) between 1 and 80),
 category text not null check (category in ('Teaching','Government')),
 subtitle text not null check (char_length(btrim(subtitle)) between 1 and 200),
 subjects text[] not null default '{}' check (cardinality(subjects)<=50 and octet_length(subjects::text)<=5000),
 published boolean not null default false,
 created_at timestamptz not null default now()
);
create unique index exam_catalogue_name on public.exam_catalogue(lower(name));
alter table public.exam_catalogue enable row level security;
revoke all on public.exam_catalogue from public, anon, authenticated;
grant select on public.exam_catalogue to anon, authenticated;
grant insert(name,category,subtitle,subjects),update(name,category,subtitle,subjects,published)
 on public.exam_catalogue to authenticated;
create policy catalogue_public on public.exam_catalogue for select to anon,authenticated using(published);
create policy catalogue_admin_read on public.exam_catalogue for select to authenticated using((select public.exam_can_manage()));
create policy catalogue_admin_add on public.exam_catalogue for insert to authenticated with check((select public.exam_can_manage()) and not published);
create policy catalogue_admin_edit on public.exam_catalogue for update to authenticated using((select public.exam_can_manage())) with check((select public.exam_can_manage()));
commit;
