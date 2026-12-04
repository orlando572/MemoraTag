-- Short code: 8 random base62 characters, printed in QR codes and written to NFC tags as mtg://<code>.
create or replace function public.gen_short_code() returns text
language sql volatile as $$
  select string_agg(substr('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', 1 + floor(random() * 62)::int, 1), '')
  from generate_series(1, 8)
$$;

alter table public.objects add column if not exists short_code text;
-- Existing objects receive their code now; rows inserted without one (e.g. the seed) get it by default.
-- A collision in this backfill (about 1 in 10^10 for a thousand objects) makes the unique index fail and
-- the migration roll back; running it again draws new codes.
update public.objects set short_code = public.gen_short_code() where short_code is null;
alter table public.objects alter column short_code set default public.gen_short_code();
alter table public.objects alter column short_code set not null;
alter table public.objects add constraint objects_short_code_format check (short_code ~ '^[0-9A-Za-z]{8}$');
create unique index if not exists objects_short_code_idx on public.objects (short_code);

-- Old tags used another format and stop working: every NFC tag must be written again.
update public.objects set nfc_written_at = null, nfc_written_by = null where nfc_written_at is not null;
