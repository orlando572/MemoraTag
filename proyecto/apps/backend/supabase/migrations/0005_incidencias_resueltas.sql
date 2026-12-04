-- Exact incidents: an incident ('issue') is closed by setting resolved_at, not by a 'resolved' event.
-- Old 'resolved' events stay as history and close nothing.
alter table public.events add column if not exists resolved_at timestamptz;
alter table public.events add column if not exists resolved_by uuid references public.profiles (id);
