-- Additive workflow upgrade. No existing watch, price, photo or journal is reclassified.
-- Seed the missing "À vendre" folder for libraries with an existing "À réparer" folder.
insert into public.folio_folders (user_id,name,sort_order,include_in_totals)
select distinct on (f.user_id) f.user_id,'À vendre',
       coalesce((select max(x.sort_order)+1 from public.folio_folders x where x.user_id=f.user_id),0),
       f.include_in_totals
from public.folio_folders f
where translate(lower(btrim(f.name)),'àé','ae')='a reparer'
  and not exists (select 1 from public.folio_folders x where x.user_id=f.user_id
                  and translate(lower(btrim(x.name)),'àé','ae')='a vendre')
order by f.user_id,f.created_at,f.id;

-- The existing owner-only RLS policies remain in force. No elevated privilege.
-- The latest recorded technical status controls the two workshop stages.
create or replace function public.folio_workshop_move_stage()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  current_item public.folio_items%rowtype;
  source_folder public.folio_folders%rowtype;
  target_folder public.folio_folders%rowtype;
  source_name text;
  target_name text;
  latest_id uuid;
begin
  if new.status is null then return new; end if;
  select * into current_item from public.folio_items
    where id=new.item_id and user_id=new.user_id for update;
  if not found or current_item.sale_price is not null then return new; end if;
  select * into source_folder from public.folio_folders
    where id=current_item.folder_id and user_id=new.user_id;
  if not found then return new; end if;
  source_name := translate(lower(btrim(source_folder.name)),'àé','ae');
  if source_name='a reparer' and new.status='ready' then
    target_name := 'a vendre';
  elsif source_name='a vendre' and new.status in ('to_check','to_repair','in_progress') then
    target_name := 'a reparer';
  else
    return new;
  end if;
  select e.id into latest_id from public.folio_workshop_events e
    where e.item_id=new.item_id and e.user_id=new.user_id and e.status is not null
    order by e.occurred_at desc,e.created_at desc,e.id desc limit 1;
  if latest_id is distinct from new.id then return new; end if;
  -- Ambiguous folder names or different accounting inclusion: do not guess.
  if (select count(*) from public.folio_folders f
      where f.user_id=new.user_id and translate(lower(btrim(f.name)),'àé','ae')=target_name) <> 1
    then return new; end if;
  select * into target_folder from public.folio_folders f
    where f.user_id=new.user_id and translate(lower(btrim(f.name)),'àé','ae')=target_name;
  if target_folder.include_in_totals is distinct from source_folder.include_in_totals then return new; end if;
  update public.folio_items i
     set folder_id=target_folder.id,
         sort_order=coalesce((select min(x.sort_order)-1 from public.folio_items x
                               where x.folder_id=target_folder.id and x.user_id=new.user_id),-1),
         updated_at=greatest(now(),i.updated_at)
   where i.id=new.item_id and i.user_id=new.user_id and i.folder_id=source_folder.id and i.sale_price is null;
  return new;
end;
$$;
revoke all on function public.folio_workshop_move_stage() from public, anon, authenticated;
create trigger folio_workshop_stage_after_insert
  after insert on public.folio_workshop_events
  for each row execute function public.folio_workshop_move_stage();
