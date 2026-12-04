-- Company events can be edited (by their author or an admin) and deleted (admins only, soft delete).
-- edited_* shows the «Editado» mark; deleted_by records who removed the event.
alter table public.events add column if not exists edited_at timestamptz;
alter table public.events add column if not exists edited_by uuid references public.profiles (id);
alter table public.events add column if not exists deleted_by uuid references public.profiles (id);
