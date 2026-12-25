-- Additive, nullable: existing aggregate fees and all other item data stay untouched.
-- RLS and table policies remain in force. Older clients may continue sending only fees.
alter table public.folio_items add column if not exists extra_costs jsonb;
comment on column public.folio_items.extra_costs is 'Optional breakdown of fees as a JSON array of {label, amount}; fees remains the accounting aggregate.';
notify pgrst, 'reload schema';
