create table public.shopping_items (
  browser_key uuid not null,
  id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 150),
  checked boolean not null default false,
  added_at timestamptz not null default now(),
  primary key (browser_key, id)
);
alter table public.shopping_items enable row level security;
revoke all on public.shopping_items from public, anon, authenticated;
grant select, insert, update, delete on public.shopping_items to anon;
create policy browser_shopping_items on public.shopping_items for all to anon
  using ('rezepte-plan:' || browser_key::text = (select current_setting('request.headers', true)::jsonb ->> 'x-client-info'))
  with check ('rezepte-plan:' || browser_key::text = (select current_setting('request.headers', true)::jsonb ->> 'x-client-info'));
