-- Migration additive : ne change aucune valeur comptable ni aucun fichier photo.
alter table public.folio_photos add column if not exists photo_kind text not null default 'unknown';
alter table public.folio_photos add constraint folio_photo_kind_check check (photo_kind in ('unknown','purchase','sale'));

create table public.folio_workshop_events (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.folio_items(id) on delete cascade,
  user_id uuid not null,
  phase text not null check (phase in ('reception','intervention','final','status')),
  status text check (status in ('to_check','to_repair','in_progress','ready')),
  notes text not null default '',
  measurements jsonb not null default '{}'::jsonb check (jsonb_typeof(measurements)='object'),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  source text not null default 'manual' check (source in ('manual','chatgpt')),
  check (status is not null or length(trim(notes))>0 or measurements <> '{}'::jsonb)
);
create index folio_workshop_events_user_date_idx on public.folio_workshop_events(user_id, occurred_at, created_at, id);
create index folio_workshop_events_item_idx on public.folio_workshop_events(item_id, occurred_at);
alter table public.folio_workshop_events enable row level security;
revoke all on public.folio_workshop_events from anon, authenticated;
grant select,insert on public.folio_workshop_events to authenticated;
create policy workshop_select_own on public.folio_workshop_events for select to authenticated
using ((select auth.uid())=user_id and exists (
  select 1 from public.folio_items i where i.id=folio_workshop_events.item_id and i.user_id=(select auth.uid())
));
create policy workshop_insert_own on public.folio_workshop_events for insert to authenticated
with check ((select auth.uid())=user_id and exists (
  select 1 from public.folio_items i where i.id=folio_workshop_events.item_id and i.user_id=(select auth.uid())
));
