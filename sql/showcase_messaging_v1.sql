begin;
-- Private mailbox. No direct API access; public wrappers invoke tightly scoped functions.
create schema showcase_chat_private;
revoke all on schema showcase_chat_private from public, anon, authenticated;
create table showcase_chat_private.conversations (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null,
 guest_hash text not null check(length(guest_hash)=64),
 item_id uuid, -- snapshot deliberately survives watch deletion
 watch_title text not null check(char_length(watch_title)<=300),
 visitor_name text not null check(char_length(visitor_name) between 1 and 60),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 owner_read_through bigint not null default 0,
 guest_read_through bigint not null default 0,
 archived boolean not null default false
);
create unique index chat_guest_watch on showcase_chat_private.conversations(owner_id,guest_hash,item_id) where item_id is not null;
create unique index chat_guest_general on showcase_chat_private.conversations(owner_id,guest_hash) where item_id is null;
create index chat_owner_updated on showcase_chat_private.conversations(owner_id,updated_at desc);
create index chat_guest_created on showcase_chat_private.conversations(guest_hash,created_at desc);
create index chat_created on showcase_chat_private.conversations(created_at);
create table showcase_chat_private.messages (
 id bigint generated always as identity primary key,
 conversation_id uuid not null references showcase_chat_private.conversations(id) on delete cascade,
 sender text not null check(sender in ('visitor','bruno')),
 body text not null check(char_length(btrim(body)) between 1 and 2000),
 request_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 unique(conversation_id,sender,request_id)
);
create index chat_messages_thread on showcase_chat_private.messages(conversation_id,id);
create index chat_messages_created on showcase_chat_private.messages(created_at) where sender='visitor';
alter table showcase_chat_private.conversations enable row level security;
alter table showcase_chat_private.messages enable row level security;
revoke all on all tables in schema showcase_chat_private from public, anon, authenticated;
revoke all on all sequences in schema showcase_chat_private from public, anon, authenticated;

-- Caller must already have checked ownership or the guest's secret capability.
create function showcase_chat_private.thread_json(p_id uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',c.id,'item_id',c.item_id,'watch_title',c.watch_title,
 'visitor_name',c.visitor_name,'archived',c.archived,'updated_at',c.updated_at,
 'messages',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'sender',m.sender,'body',m.body,'created_at',m.created_at) order by m.id)
 from showcase_chat_private.messages m where m.conversation_id=c.id),'[]'::jsonb))
 from showcase_chat_private.conversations c where c.id=p_id;
$$;
create function showcase_chat_private.list_json(p_owner uuid,p_hash text,p_is_owner boolean) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t) order by t.updated_at desc,t.id),'[]'::jsonb) from (
 select c.id,c.item_id,c.watch_title,c.visitor_name,c.archived,c.updated_at,
 (select left(m.body,160) from showcase_chat_private.messages m where m.conversation_id=c.id order by m.id desc limit 1) as preview,
 (select count(*) from showcase_chat_private.messages m where m.conversation_id=c.id and
  ((p_is_owner and m.sender='visitor' and m.id>c.owner_read_through) or
   (not p_is_owner and m.sender='bruno' and m.id>c.guest_read_through))) as unread
 from showcase_chat_private.conversations c where c.owner_id=p_owner and (p_is_owner or c.guest_hash=p_hash)
 order by c.updated_at desc,c.id limit 500
 ) t;
$$;

create function showcase_chat_private.guest(p_action text,p_token text,p_conversation uuid,p_item uuid,p_name text,p_body text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 v_owner uuid; v_hash text; v_title text; v_name text; v_body text; v_id uuid;
 v_inserted bigint; v_archived boolean;
begin
 -- Signed-out visitors use a 256-bit bearer capability; never accept an owner identity from the client.
 if auth.uid() is not null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Accès à la messagerie refusé.' using errcode='42501'; end if;
 select owner_user_id into v_owner from public.folio_showcase_config where singleton;
 if v_owner is null then raise exception 'Messagerie indisponible.'; end if;
 v_hash:=encode(extensions.digest(p_token,'sha256'),'hex');
 if p_action='list' then return showcase_chat_private.list_json(v_owner,v_hash,false); end if;
 if p_action in ('start','send') then
  v_body:=btrim(coalesce(p_body,''));
  if char_length(v_body) not between 1 and 2000 or p_request is null then raise exception 'Le message doit contenir entre 1 et 2 000 caractères.'; end if;
  -- Serialize guest writes for a small private showcase; cap public abuse, including fresh tokens.
  perform pg_advisory_xact_lock(768204311);
 end if;
 if p_action='start' then
  v_name:=btrim(coalesce(p_name,''));
  if char_length(v_name) not between 1 and 60 then raise exception 'Indiquez un prénom (60 caractères maximum).'; end if;
  select c.id into v_id from showcase_chat_private.conversations c where c.owner_id=v_owner and c.guest_hash=v_hash and c.item_id is not distinct from p_item for update;
  if v_id is null then
   if p_item is null then v_title:='Question générale'; else
    select left(coalesce(nullif(btrim(s.listing_title),''),'Montre'),300) into v_title from public.folio_showcase_items_v3() s where s.id=p_item and s.sale_status='available';
    if v_title is null then raise exception 'Cette montre n’est plus disponible.'; end if;
   end if;
   if (select count(*) from showcase_chat_private.conversations where created_at>now()-interval '1 hour')>=60 or
      (select count(*) from showcase_chat_private.conversations where guest_hash=v_hash and created_at>now()-interval '1 hour')>=8 or
      (select count(*) from showcase_chat_private.conversations where guest_hash=v_hash)>=80 then raise exception 'Trop de nouvelles conversations. Réessayez plus tard.'; end if;
   insert into showcase_chat_private.conversations(owner_id,guest_hash,item_id,watch_title,visitor_name)
   values(v_owner,v_hash,p_item,v_title,v_name) returning id into v_id;
  end if;
 elsif p_action in ('read','send') then
  select c.id into v_id from showcase_chat_private.conversations c where c.id=p_conversation and c.owner_id=v_owner and c.guest_hash=v_hash for update;
  if v_id is null then raise exception 'Conversation introuvable.' using errcode='42501'; end if;
 else raise exception 'Action inconnue.'; end if;
 if p_action in ('start','send') then
  if not exists(select 1 from showcase_chat_private.messages where conversation_id=v_id and sender='visitor' and request_id=p_request) then
   if (select count(*) from showcase_chat_private.messages where sender='visitor' and created_at>now()-interval '1 hour')>=240 or
      (select count(*) from showcase_chat_private.messages where conversation_id=v_id and sender='visitor' and created_at>now()-interval '1 minute')>=6 or
      (select count(*) from showcase_chat_private.messages where conversation_id=v_id)>=500 then raise exception 'Limite de messages atteinte. Réessayez plus tard.'; end if;
   insert into showcase_chat_private.messages(conversation_id,sender,body,request_id) values(v_id,'visitor',v_body,p_request) returning id into v_inserted;
   update showcase_chat_private.conversations set updated_at=clock_timestamp(),archived=false where id=v_id;
  end if;
 end if;
 update showcase_chat_private.conversations set guest_read_through=greatest(guest_read_through,coalesce((select max(id) from showcase_chat_private.messages where conversation_id=v_id and sender='bruno'),0)) where id=v_id;
 return showcase_chat_private.thread_json(v_id);
end;
$$;

create function showcase_chat_private.owner(p_action text,p_conversation uuid,p_body text,p_request uuid,p_archived boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_id uuid; v_body text;
begin
 if v_owner is null or not exists(select 1 from public.folio_showcase_config where singleton and owner_user_id=v_owner) then raise exception 'Accès à la messagerie refusé.' using errcode='42501'; end if;
 if p_action='list' then return showcase_chat_private.list_json(v_owner,null,true); end if;
 select c.id into v_id from showcase_chat_private.conversations c where c.id=p_conversation and c.owner_id=v_owner for update;
 if v_id is null then raise exception 'Conversation introuvable.' using errcode='42501'; end if;
 if p_action='send' then
  v_body:=btrim(coalesce(p_body,''));
  if char_length(v_body) not between 1 and 2000 or p_request is null then raise exception 'Le message doit contenir entre 1 et 2 000 caractères.'; end if;
  if not exists(select 1 from showcase_chat_private.messages where conversation_id=v_id and sender='bruno' and request_id=p_request) then
   if (select count(*) from showcase_chat_private.messages where conversation_id=v_id)>=500 then raise exception 'Limite de cette conversation atteinte.'; end if;
   insert into showcase_chat_private.messages(conversation_id,sender,body,request_id) values(v_id,'bruno',v_body,p_request);
   update showcase_chat_private.conversations set updated_at=clock_timestamp(),archived=false where id=v_id;
  end if;
 elsif p_action='archive' then
  if p_archived is null then raise exception 'Action invalide.'; end if;
  update showcase_chat_private.conversations set archived=p_archived where id=v_id;
 elsif p_action<>'read' then raise exception 'Action inconnue.'; end if;
 update showcase_chat_private.conversations set owner_read_through=greatest(owner_read_through,coalesce((select max(id) from showcase_chat_private.messages where conversation_id=v_id and sender='visitor'),0)) where id=v_id;
 return showcase_chat_private.thread_json(v_id);
end;
$$;

revoke all on all functions in schema showcase_chat_private from public,anon,authenticated;
grant usage on schema showcase_chat_private to anon,authenticated;
grant execute on function showcase_chat_private.guest(text,text,uuid,uuid,text,text,uuid) to anon;
grant execute on function showcase_chat_private.owner(text,uuid,text,uuid,boolean) to authenticated;
create function public.showcase_chat_guest_v1(p_action text,p_token text,p_conversation uuid default null,p_item uuid default null,p_name text default null,p_body text default null,p_request uuid default null) returns jsonb
language sql security invoker set search_path='' as $$ select showcase_chat_private.guest(p_action,p_token,p_conversation,p_item,p_name,p_body,p_request); $$;
create function public.showcase_chat_owner_v1(p_action text,p_conversation uuid default null,p_body text default null,p_request uuid default null,p_archived boolean default null) returns jsonb
language sql security invoker set search_path='' as $$ select showcase_chat_private.owner(p_action,p_conversation,p_body,p_request,p_archived); $$;
revoke all on function public.showcase_chat_guest_v1(text,text,uuid,uuid,text,text,uuid) from public,anon,authenticated;
revoke all on function public.showcase_chat_owner_v1(text,uuid,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.showcase_chat_guest_v1(text,text,uuid,uuid,text,text,uuid) to anon;
grant execute on function public.showcase_chat_owner_v1(text,uuid,text,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
