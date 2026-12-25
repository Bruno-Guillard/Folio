-- Optional theme preferences; no change to the owner's accounting settings.
alter table public.folio_settings add column if not exists theme jsonb;
alter table public.folio_settings add constraint folio_settings_theme_valid check (
  theme is null or (
    jsonb_typeof(theme) = 'object'
    and theme - array['background','primary','secondary','loss','updatedAt'] = '{}'::jsonb
    and theme ?& array['background','primary','secondary','loss','updatedAt']
    and coalesce(theme->>'background','') ~ '^#[0-9a-fA-F]{6}$'
    and coalesce(theme->>'primary','') ~ '^#[0-9a-fA-F]{6}$'
    and coalesce(theme->>'secondary','') ~ '^#[0-9a-fA-F]{6}$'
    and coalesce(theme->>'loss','') ~ '^#[0-9a-fA-F]{6}$'
    and jsonb_typeof(theme->'updatedAt') = 'number'
  )
);
