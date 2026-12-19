-- Step 03. Run this entire script once in the exam project's SQL Editor.
-- Existing Auth users create their profile on first save. No change to Auth.
begin;
create table public.student_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 80),
  mobile text not null check (mobile ~ '^[+]91[6-9][0-9]{9}$'),
  district text check (char_length(district) between 1 and 60),
  target_exam text check (char_length(target_exam) between 1 and 80),
  preferred_language text check (preferred_language in ('English','Odia')),
  whatsapp_opt_in boolean not null default false,
  whatsapp_opted_in_at timestamptz,
  account_status text not null default 'active' check (account_status in ('active','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (whatsapp_opt_in = (whatsapp_opted_in_at is not null))
);
alter table public.student_profiles enable row level security;
revoke all on public.student_profiles from public, anon, authenticated;
grant select on public.student_profiles to authenticated;
grant insert (id, full_name, mobile, district, target_exam, preferred_language, whatsapp_opt_in)
  on public.student_profiles to authenticated;
grant update (full_name, mobile, district, target_exam, preferred_language, whatsapp_opt_in)
  on public.student_profiles to authenticated;
create policy student_read on public.student_profiles for select to authenticated
  using (id = (select auth.uid()));
create policy student_create on public.student_profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy student_edit on public.student_profiles for update to authenticated
  using (id = (select auth.uid()) and account_status='active')
  with check (id = (select auth.uid()) and account_status='active');
create function public.stamp_student_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    if new.mobile is distinct from old.mobile then
      new.whatsapp_opt_in := false;
    end if;
  end if;
  if not new.whatsapp_opt_in then
    new.whatsapp_opted_in_at := null;
  elsif tg_op = 'INSERT' then
    new.whatsapp_opted_in_at := now();
  elsif not old.whatsapp_opt_in then
    new.whatsapp_opted_in_at := now();
  else
    new.whatsapp_opted_in_at := old.whatsapp_opted_in_at;
  end if;
  return new;
end;
$$;
revoke execute on function public.stamp_student_profile() from public, anon, authenticated;
create trigger student_profile_stamp before insert or update on public.student_profiles
  for each row execute function public.stamp_student_profile();
commit;
