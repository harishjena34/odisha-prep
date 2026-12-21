-- Run once after 23_safe_archive.sql, before deploying the updated apps.
begin;
create table public.exam_categories (
 id uuid primary key default gen_random_uuid(),
 name text not null unique check (length(name) between 1 and 60
  and name=btrim(regexp_replace(name,'[[:space:]]+',' ','g')) and lower(name) not in ('all','all exams')),
 description text not null default '' check (length(description)<=200),
 sort_order integer not null default 0 check(sort_order between 0 and 9999),
 archived boolean not null default false,
 revision bigint not null default 1
);
create unique index exam_categories_unique_name on public.exam_categories(lower(name));
alter table public.exam_categories enable row level security;
revoke all on public.exam_categories from public,anon,authenticated;
grant select on public.exam_categories to anon,authenticated;
create policy active_filters on public.exam_categories for select to anon,authenticated using(not archived);
insert into public.exam_categories(name,sort_order) values ('Teaching',10),('Government',20);
alter table public.exam_catalogue drop constraint exam_catalogue_category_check,
 add constraint catalogue_category_fk foreign key(category) references public.exam_categories(name)
 on update cascade on delete restrict;
create index exam_category_lookup on public.exam_catalogue(category);

-- An archived exam can follow a category rename, but cannot be edited directly.
drop trigger guard_exam on public.exam_catalogue;
create trigger guard_exam before update on public.exam_catalogue for each row
 when (pg_trigger_depth()=0 or (to_jsonb(old)-'category') is distinct from (to_jsonb(new)-'category'))
 execute function exam_private.guard_content();
create function exam_private.validate_category() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.category=old.category then return new; end if;
 perform 1 from public.exam_categories where name=new.category and not archived for share;
 if not found then raise exception 'Select an active category. Reopen the exam editor to refresh.'; end if;
 return new;
end $$;
revoke all on function exam_private.validate_category() from public,anon,authenticated;
create trigger check_category before insert or update of category on public.exam_catalogue
 for each row execute function exam_private.validate_category();

create function public.admin_categories(p_action text default 'list', p_id uuid default null,
 p_revision bigint default null,p_name text default null,p_description text default '',p_order int default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 item public.exam_categories%rowtype;
 label text:=btrim(regexp_replace(p_name,'[[:space:]]+',' ','g'));
 details text:=btrim(coalesce(p_description,''));
begin
 if public.exam_can_manage() is not true then raise exception 'Administrator required.' using errcode='42501'; end if;
 if p_action is null or p_action not in ('list','create','edit','archive','restore','delete')
 then raise exception 'Unknown category action.'; end if;
 if p_action in ('edit','create') then
  if label is null or length(label) not between 1 and 60 or lower(label) in ('all','all exams')
   then raise exception 'Enter a category name other than All or All exams.'; end if;
  if length(details)>200 or p_order is null or p_order not between 0 and 9999
   then raise exception 'Use up to 200 characters and an order from 0 to 9999.'; end if;
 end if;
 if p_action='create' then
  insert into public.exam_categories(name,description,sort_order) values(label,details,p_order);
 elsif p_action<>'list' then
  select * into item from public.exam_categories where id=p_id for update;
  if not found or item.revision is distinct from p_revision then raise exception 'Category changed. Refresh before trying again.'; end if;
  if item.archived <> (p_action in ('restore','delete')) then raise exception 'Check the category status and refresh.'; end if;
  if p_action='delete' then
   if exists(select from public.exam_catalogue where category=item.name) then raise exception 'Linked exams prevent deletion.'; end if;
   delete from public.exam_categories where id=p_id;
  elsif p_action='edit' then
   update public.exam_categories set name=label,description=details,sort_order=p_order,revision=revision+1 where id=p_id;
  else
   update public.exam_categories set archived=(p_action='archive'),revision=revision+1 where id=p_id;
  end if;
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(c)||jsonb_build_object('linked',
   (select count(*) from public.exam_catalogue e where e.category=c.name))
   order by c.sort_order,c.name),'[]'::jsonb) from public.exam_categories c);
exception when unique_violation then raise exception 'That name already exists. Check active and archived categories.';
end $$;
revoke all on function public.admin_categories(text,uuid,bigint,text,text,int) from public,anon,authenticated;
grant execute on function public.admin_categories(text,uuid,bigint,text,text,int) to authenticated;
notify pgrst,'reload schema';
commit;
