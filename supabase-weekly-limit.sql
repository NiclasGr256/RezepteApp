create table public.weekly_plan_settings (
  browser_key uuid primary key,
  recipe_limit integer not null check (recipe_limit > 0)
);
alter table public.weekly_plan_settings enable row level security;
revoke all on public.weekly_plan_settings from public, anon, authenticated;
grant select, insert, update on public.weekly_plan_settings to anon;
create policy browser_weekly_plan_settings on public.weekly_plan_settings for all to anon
  using ('rezepte-plan:' || browser_key::text = (select current_setting('request.headers', true)::jsonb ->> 'x-client-info'))
  with check ('rezepte-plan:' || browser_key::text = (select current_setting('request.headers', true)::jsonb ->> 'x-client-info'));

create function public.enforce_weekly_recipe_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  allowed integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.browser_key::text, 0));
  if exists (
    select 1 from public.weekly_recipes
    where browser_key = new.browser_key and recipe_id = new.recipe_id
  ) then
    return new;
  end if;

  select recipe_limit into allowed from public.weekly_plan_settings
    where browser_key = new.browser_key;
  if (select count(*) from public.weekly_recipes where browser_key = new.browser_key) >= coalesce(allowed, 7) then
    raise exception 'weekly_recipe_limit' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_weekly_recipe_limit() from public, anon, authenticated;
create trigger enforce_weekly_recipe_limit before insert on public.weekly_recipes
  for each row execute function public.enforce_weekly_recipe_limit();
