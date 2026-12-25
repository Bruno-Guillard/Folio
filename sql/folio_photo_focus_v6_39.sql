-- Non-destructive per-photo focal point. Existing images remain centred.
alter table public.folio_photos
  add column if not exists focus_x double precision not null default 0.5,
  add column if not exists focus_y double precision not null default 0.5;
alter table public.folio_photos
  add constraint folio_photo_focus_x_range check (focus_x between 0 and 1),
  add constraint folio_photo_focus_y_range check (focus_y between 0 and 1);
-- Existing owner-only SELECT/UPDATE policies already protect these columns.
