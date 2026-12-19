-- Run separately. Replace only the text PASTE-YOUR-OWN-UID-HERE with your own
-- confirmed Supabase Auth User UID. Never accept a UID sent by another person.
do $$
declare
  chosen uuid := 'PASTE-YOUR-OWN-UID-HERE';
begin
  if not exists (select 1 from auth.users where id = chosen and email_confirmed_at is not null) then
    raise exception 'Confirmed email account required';
  end if;
  insert into exam_private.admin_users(user_id) values (chosen) on conflict do nothing;
end;
$$;
-- To revoke later, run this separately with the correct UID:
-- delete from exam_private.admin_users where user_id = 'PASTE-YOUR-OWN-UID-HERE';
