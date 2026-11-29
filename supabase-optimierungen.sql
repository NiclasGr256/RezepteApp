-- Papierkorb, Portionen im Wochenplan, Vorrat und Fotospeicher.
-- Teil 1 ist abwärtskompatibel und kann vor dem Veröffentlichen laufen.

-- Gelöschte Rezepte bekommen nur einen Zeitstempel und lassen sich wiederherstellen.
alter table public.shared_recipes add column if not exists deleted_at timestamptz;
create index if not exists shared_recipes_active_idx on public.shared_recipes (created_at desc, id desc) where deleted_at is null;

-- Änderungszeit, damit die App nur bei Änderungen alle Rezepte neu lädt.
alter table public.shared_recipes add column if not exists updated_at timestamptz not null default now();
create or replace function public.touch_shared_recipe()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.touch_shared_recipe() from public, anon, authenticated;
drop trigger if exists touch_shared_recipe on public.shared_recipes;
create trigger touch_shared_recipe before update on public.shared_recipes
  for each row execute function public.touch_shared_recipe();

-- Wie viele Portionen pro Wochengericht gekocht werden. Leer heißt: wie im Rezept.
alter table public.weekly_recipes add column if not exists servings integer check (servings between 1 and 1000);

-- Zutaten, die ein Haushalt fast immer da hat. Leer heißt: Salz, Pfeffer, Wasser.
alter table public.weekly_plan_settings add column if not exists pantry text[] check (pantry is null or cardinality(pantry) <= 300);

-- Fotos liegen öffentlich lesbar im Speicher. Hochladen ja, Überschreiben und Löschen nein.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-photos', 'recipe-photos', true, 3145728, array['image/jpeg'])
on conflict (id) do nothing;
drop policy if exists recipe_photos_upload on storage.objects;
create policy recipe_photos_upload on storage.objects for insert to anon
  with check (bucket_id = 'recipe-photos' and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');

-- Rezeptfotos dürfen jetzt auch ein Link in diesen Speicher sein.
alter table public.shared_recipes drop constraint if exists recipes_photo_check;
alter table public.shared_recipes add constraint recipes_photo_check check (
  photo = ''
  or (char_length(photo) <= 2500000 and photo ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$')
  or photo ~ '^https://toqdzgxitihqxywwyoqd\.supabase\.co/storage/v1/object/public/recipe-photos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
);

-- Teil 2 erst nach dem Veröffentlichen der neuen App ausführen:
-- Besucher können Rezepte dann nur noch in den Papierkorb legen, nicht endgültig löschen.
-- revoke delete on public.shared_recipes from anon;
