-- UtkalMock: public pricing for visible, eligible offers only.
begin;
create or replace function public.public_pricing()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with paid as (
    select t.id, e.name || ' · ' || t.title as label
    from public.mock_tests t
    join public.exam_catalogue e on e.id = t.exam_id
    where t.published and e.published and t.requires_access
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'title', p.title, 'rupees', p.rupees, 'months', p.months,
    'tests', coalesce(included.labels, '[]'::jsonb)
  ) order by p.created_at desc, p.id), '[]'::jsonb)
  from exam_private.plans p
  cross join lateral (
    select count(*) as matched, jsonb_agg(label order by label) as labels
    from paid where id = any(p.tests)
  ) included
  where p.visible and exists (select 1 from paid)
    and included.matched = cardinality(p.tests);
$$;
revoke all on function public.public_pricing() from public, anon, authenticated;
grant execute on function public.public_pricing() to anon, authenticated;
notify pgrst, 'reload schema';
commit;
