create table if not exists public.ticks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  task text not null,
  primary key (user_id, day, task)
);

create table if not exists public.exam_weeks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  week_start date not null,
  primary key (user_id, week_start)
);

create table if not exists public.month_notes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month date not null,
  note text not null,
  primary key (user_id, month)
);

alter table public.ticks enable row level security;
alter table public.exam_weeks enable row level security;
alter table public.month_notes enable row level security;

grant select, insert, update, delete on public.ticks to authenticated;
grant select, insert, update, delete on public.exam_weeks to authenticated;
grant select, insert, update, delete on public.month_notes to authenticated;

drop policy if exists ticks_owner_all on public.ticks;
create policy ticks_owner_all
  on public.ticks
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists exam_weeks_owner_all on public.exam_weeks;
create policy exam_weeks_owner_all
  on public.exam_weeks
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists month_notes_owner_all on public.month_notes;
create policy month_notes_owner_all
  on public.month_notes
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
