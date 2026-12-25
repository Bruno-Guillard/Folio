-- Optional presentation metadata only. The existing per-user folder policies
-- also protect these thumbnails; no new public access or storage bucket.
alter table public.folio_folders
  add column if not exists appearance jsonb;

alter table public.folio_folders
  add constraint folio_folders_appearance_valid check (
    appearance is null or (
      jsonb_typeof(appearance) = 'object'
      and appearance - array['color','image','updatedAt'] = '{}'::jsonb
      and appearance ? 'updatedAt'
      and jsonb_typeof(appearance->'updatedAt') = 'number'
      and (appearance->>'color' is null or appearance->>'color' ~ '^#[0-9a-fA-F]{6}$')
      and (appearance->>'image' is null or (
        length(appearance->>'image') <= 65536
        and appearance->>'image' ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
      ))
    )
  );
