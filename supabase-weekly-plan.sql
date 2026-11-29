create table public.weekly_recipes (
  browser_key uuid not null,
  recipe_id uuid not null references public.shared_recipes(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (browser_key, recipe_id)
);
create table public.shopping_checks (
  browser_key uuid not null,
  recipe_id uuid not null,
  line_index integer not null check (line_index between 0 and 9999),
  ingredient text not null check (char_length(ingredient) between 1 and 10000),
  primary key (browser_key, recipe_id, line_index),
  foreign key (browser_key, recipe_id) references public.weekly_recipes on delete cascade
);
create index weekly_recipes_recipe_idx on public.weekly_recipes(recipe_id);
alter table public.weekly_recipes enable row level security;
alter table public.shopping_checks enable row level security;
revoke all on public.weekly_recipes, public.shopping_checks from public, anon, authenticated;
grant select, insert, update, delete on public.weekly_recipes, public.shopping_checks to anon;
create policy browser_weekly_recipes on public.weekly_recipes for all to anon
  using ('rezepte-plan:' || browser_key::text = (select current_setting('request.headers', true)::jsonb ->> 'x-client-info'))
  with check ('rezepte-plan:' || browser_key::text = (select current_setting('request.headers', true)::jsonb ->> 'x-client-info'));
create policy browser_shopping_checks on public.shopping_checks for all to anon
  using ('rezepte-plan:' || browser_key::text = (select current_setting('request.headers', true)::jsonb ->> 'x-client-info'))
  with check ('rezepte-plan:' || browser_key::text = (select current_setting('request.headers', true)::jsonb ->> 'x-client-info'));
