-- Display name: shown instead of the email wherever people see who did something (events, resolved
-- incidents, members). Optional: accounts without one keep showing their email until they set it.
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add constraint profiles_display_name_length
  check (display_name is null or char_length(display_name) between 1 and 60);

-- Sign-up can send it as user metadata (options.data.display_name); the trigger copies it.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, coalesce(new.email, ''), nullif(left(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 60), ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
