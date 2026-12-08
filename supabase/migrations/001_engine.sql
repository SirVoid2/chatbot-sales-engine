begin;
create extension if not exists pgcrypto;
create table public.profiles (id uuid primary key references auth.users on delete cascade, owner_id uuid generated always as (id) stored, sender_name text, sender_email text, mailing_address text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.campaigns (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,name text not null check(length(name) between 1 and 160),status text not null default 'draft' check(status in ('draft','approved','confirmed','sent')),confirmed_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(id,owner_id));
create table public.prospects (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,campaign_id uuid,name text not null,email text not null check(email=lower(email) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),website text not null,contact_source text not null,research text not null default '',status text not null default 'new',created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(id,owner_id),unique(owner_id,email),foreign key(campaign_id,owner_id) references campaigns(id,owner_id));
alter table prospects add constraint prospect_campaign_owner unique(id,campaign_id,owner_id);
create table public.email_drafts (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,campaign_id uuid not null,prospect_id uuid not null,subject text not null check(subject !~ E'[\r\n]'),body text not null,status text not null default 'draft' check(status in ('draft','approved','sending','sent','failed','uncertain')),sent_at timestamptz,gmail_message_id text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(id,owner_id),unique(campaign_id,prospect_id),foreign key(campaign_id,owner_id) references campaigns(id,owner_id),foreign key(prospect_id,owner_id) references prospects(id,owner_id));
alter table email_drafts add constraint draft_campaign_membership foreign key(prospect_id,campaign_id,owner_id) references prospects(id,campaign_id,owner_id);
create table public.email_events (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,draft_id uuid,status text not null,message_id text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),foreign key(draft_id,owner_id) references email_drafts(id,owner_id));
create table public.suppressions (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,email text not null check(email=lower(email)),reason text not null default 'opt-out',created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(owner_id,email));
create table public.customers (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,prospect_id uuid not null,name text not null,email text not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(id,owner_id),unique(owner_id,prospect_id),foreign key(prospect_id,owner_id) references prospects(id,owner_id));
create table public.payments (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,prospect_id uuid not null,stripe_session_id text unique,stripe_payment_intent text,amount integer not null default 19900 check(amount=19900),currency text not null default 'usd' check(currency='usd'),status text not null default 'pending' check(status in ('pending','paid','failed','expired')),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(id,owner_id),foreign key(prospect_id,owner_id) references prospects(id,owner_id));
create table public.chatbots (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,customer_id uuid not null,payment_id uuid not null unique,config jsonb not null,active boolean not null default false,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(id,owner_id),foreign key(customer_id,owner_id) references customers(id,owner_id),foreign key(payment_id,owner_id) references payments(id,owner_id));
create table public.chatbot_knowledge (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,chatbot_id uuid not null,content text not null check(length(content)<=20000),approved boolean not null default false,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),foreign key(chatbot_id,owner_id) references chatbots(id,owner_id));
alter table chatbot_knowledge add constraint one_knowledge_document unique(chatbot_id);
create table public.deliveries (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,payment_id uuid not null unique,chatbot_id uuid not null,customer_id uuid not null,path text,status text not null default 'pending' check(status in ('pending','ready','sending','sent','uncertain')),message_id text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(id,owner_id),foreign key(payment_id,owner_id) references payments(id,owner_id),foreign key(chatbot_id,owner_id) references chatbots(id,owner_id),foreign key(customer_id,owner_id) references customers(id,owner_id));
create table public.processed_webhook_events (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,event_id text unique not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table public.gmail_connections (id uuid primary key default gen_random_uuid(),owner_id uuid not null unique references auth.users,email text not null,encrypted_refresh_token text not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table public.audit_logs (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,action text not null,entity text not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table public.leads (id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users,chatbot_id uuid not null,name text not null,email text not null,consent boolean not null check(consent),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),foreign key(chatbot_id,owner_id) references chatbots(id,owner_id));
create table public.rate_limits (key text primary key,n integer not null,expires_at timestamptz not null);
create function public.touch_updated() returns trigger language plpgsql set search_path=public as $$begin new.updated_at=now(); return new;end$$;
do $$declare t text;begin foreach t in array array['profiles','prospects','campaigns','email_drafts','email_events','suppressions','customers','payments','chatbots','chatbot_knowledge','deliveries','processed_webhook_events','gmail_connections','audit_logs','leads'] loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from anon,authenticated',t);
execute format('grant all on public.%I to service_role',t);
execute format('grant select on public.%I to authenticated',t);
execute format('create policy tenant_read on public.%I for select to authenticated using(owner_id=auth.uid())',t);
execute format('create index on public.%I(owner_id,created_at)',t);
execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated()',t);
end loop;end$$;
-- Only server service-role code mutates business tables. End-user JWTs are read-only.
alter table public.rate_limits enable row level security;
grant all on rate_limits to service_role;
-- OAuth tokens are never exposed through the authenticated Data API.
drop policy tenant_read on public.gmail_connections;
revoke select on gmail_connections from authenticated;
create function public.campaign_guard() returns trigger language plpgsql set search_path=public as $$
declare n int;begin
if tg_op='UPDATE' and old.campaign_id is not null and exists(select 1 from campaigns where id=old.campaign_id and status in ('confirmed','sent')) then raise exception 'Confirmed campaign prospects are immutable';end if;
if new.campaign_id is not null then
perform 1 from campaigns where id=new.campaign_id for update;
if exists(select 1 from campaigns where id=new.campaign_id and status in ('confirmed','sent')) then raise exception 'Campaign already confirmed';end if;
select count(*) into n from prospects where campaign_id=new.campaign_id and id<>new.id;
if n>=50 then raise exception 'Campaign limit is 50';end if;
update campaigns set status='draft',confirmed_at=null where id=new.campaign_id;
if tg_op='UPDATE' and (new.name<>old.name or new.email<>old.email or new.website<>old.website or new.research<>old.research) then update email_drafts set status='draft' where prospect_id=new.id and status in ('draft','approved','failed');end if;
end if;return new;end$$;
create trigger prospect_guard before insert or update on prospects for each row execute function campaign_guard();
create function public.draft_guard() returns trigger language plpgsql set search_path=public as $$begin
perform 1 from campaigns where id=new.campaign_id for update;
if tg_op='UPDATE' and old.status in ('sending','sent','uncertain') and (new.body<>old.body or new.subject<>old.subject or new.status<>old.status) and current_setting('app.sending',true) is distinct from 'true' then raise exception 'Sending or sent drafts are immutable';end if;
if tg_op='INSERT' or new.body<>old.body or new.subject<>old.subject then
if exists(select 1 from campaigns where id=new.campaign_id and status in ('confirmed','sent')) then raise exception 'Confirmed campaign is immutable';end if;
new.status='draft';update campaigns set status='draft',confirmed_at=null where id=new.campaign_id;

end if;return new;end$$;
create trigger draft_guard before insert or update on email_drafts for each row execute function draft_guard();
create function public.approve_campaign(p_owner uuid,p_campaign uuid,p_confirm boolean default false) returns void language plpgsql security definer set search_path=public as $$declare c campaigns;begin
select * into c from campaigns where id=p_campaign and owner_id=p_owner for update;if not found then raise exception 'Unauthorized';end if;
if c.status not in ('draft','approved') then raise exception 'Campaign cannot be changed';end if;
if not exists(select 1 from prospects where campaign_id=c.id) or exists(select 1 from prospects p where p.campaign_id=c.id and not exists(select 1 from email_drafts d where d.prospect_id=p.id and d.campaign_id=c.id and d.status='approved')) then raise exception 'Approve one draft per prospect first';end if;
if p_confirm and c.status<>'approved' then raise exception 'Approve campaign before confirmation';end if;
update campaigns set status=case when p_confirm then 'confirmed' else 'approved' end,confirmed_at=case when p_confirm then now() else null end where id=c.id;
end$$;
create function public.claim_send(p_owner uuid,p_draft uuid) returns boolean language plpgsql security definer set search_path=public as $$declare d email_drafts;p prospects;begin
select * into d from email_drafts where id=p_draft and owner_id=p_owner for update;if not found then raise exception 'Unauthorized';end if;
select * into p from prospects where id=d.prospect_id for update;
if d.status<>'approved' or d.sent_at is not null or not exists(select 1 from campaigns where id=d.campaign_id and owner_id=p_owner and status='confirmed') then return false;end if;
if exists(select 1 from suppressions where owner_id=p_owner and email=p.email) then return false;end if;
perform set_config('app.sending','true',true);update email_drafts set status='sending' where id=d.id;return true;end$$;
create function public.finish_send(p_owner uuid,p_draft uuid,p_message text,p_status text) returns void language plpgsql security definer set search_path=public as $$begin
if p_status not in ('sent','uncertain') then raise exception 'Invalid outcome';end if;
perform set_config('app.sending','true',true);update email_drafts set status=p_status,gmail_message_id=p_message,sent_at=case when p_status='sent' then now() else null end where id=p_draft and owner_id=p_owner and status='sending';
insert into email_events(owner_id,draft_id,status,message_id) values(p_owner,p_draft,p_status,p_message);
end$$;
create function public.fulfill_payment(p_order uuid,p_session text,p_event text,p_intent text) returns uuid language plpgsql security definer set search_path=public as $$
declare o payments;p prospects;c uuid;b uuid;d uuid;begin
select * into o from payments where id=p_order and stripe_session_id=p_session for update;if not found then raise exception 'Unknown payment';end if;
if exists(select 1 from processed_webhook_events where event_id=p_event and owner_id<>o.owner_id) then raise exception 'Event tenant mismatch';end if;
insert into processed_webhook_events(owner_id,event_id) values(o.owner_id,p_event) on conflict(event_id) do nothing;
select id into d from deliveries where payment_id=o.id;if d is not null then return d;end if;
select * into p from prospects where id=o.prospect_id and owner_id=o.owner_id;
update payments set status='paid',stripe_payment_intent=p_intent where id=o.id;
insert into customers(owner_id,prospect_id,name,email) values(o.owner_id,p.id,p.name,p.email) on conflict(owner_id,prospect_id) do update set name=excluded.name returning id into c;
insert into chatbots(owner_id,customer_id,payment_id,config) values(o.owner_id,c,o.id,jsonb_build_object('name',p.name,'greeting','Hello! How can we help?','color','#0f766e','contact_url',p.website,'allowed_origin',p.website,'escalation','Please contact the business through its official website for this information.')) returning id into b;
insert into deliveries(owner_id,payment_id,chatbot_id,customer_id) values(o.owner_id,o.id,b,c) returning id into d;return d;
end$$;
create function public.consume_rate_limit(p_key text,p_limit int) returns boolean language plpgsql security definer set search_path=public as $$declare v int;begin
insert into rate_limits(key,n,expires_at) values(p_key,1,now()+interval '1 minute') on conflict(key) do update set n=case when rate_limits.expires_at<now() then 1 else rate_limits.n+1 end,expires_at=case when rate_limits.expires_at<now() then now()+interval '1 minute' else rate_limits.expires_at end returning n into v;return v<=p_limit;end$$;
-- No SECURITY DEFINER function can be called by anonymous or authenticated clients.
revoke all on function approve_campaign(uuid,uuid,boolean),claim_send(uuid,uuid),finish_send(uuid,uuid,text,text),fulfill_payment(uuid,text,text,text),consume_rate_limit(text,int) from public,anon,authenticated;
grant execute on function approve_campaign(uuid,uuid,boolean),claim_send(uuid,uuid),finish_send(uuid,uuid,text,text),fulfill_payment(uuid,text,text,text),consume_rate_limit(text,int) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('deliveries','deliveries',false,5242880,array['application/zip']) on conflict(id) do nothing;
commit;



