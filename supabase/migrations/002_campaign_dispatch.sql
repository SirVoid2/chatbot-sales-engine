begin;
alter table campaigns add column dispatch_state text
  check (dispatch_state in ('queued','paused','complete','review'));
alter table campaigns add column dispatch_note text;
alter table email_drafts drop constraint email_drafts_status_check;
alter table email_drafts add constraint email_drafts_status_check check
  (status in ('draft','approved','sending','sent','failed','uncertain','suppressed'));
create index campaign_dispatch_queue on campaigns(updated_at) where dispatch_state='queued';
create index draft_dispatch_queue on email_drafts(campaign_id,status);

-- Previously confirmed campaigns are not queued by this migration.
create function enqueue_campaign(p_owner uuid,p_campaign uuid) returns void
language plpgsql security definer set search_path=public as $$
declare c campaigns;
begin
  select * into strict c from campaigns where id=p_campaign and owner_id=p_owner for update;
  if c.dispatch_state in ('queued','complete','review') then return; end if;
  if c.status='approved' then perform approve_campaign(p_owner,p_campaign,true);
  elsif c.status<>'confirmed' then raise exception 'Approve campaign before launch';
  end if;
  update campaigns set dispatch_state='queued',dispatch_note=null where id=c.id;
end $$;

-- Each claim is committed before contacting Gmail. Only one message per campaign
-- can be in flight. A stale claim may have reached Gmail and is never retried.
create function next_campaign_email(p_campaign uuid default null) returns setof email_drafts
language plpgsql security definer set search_path=public as $$
declare c campaigns; d email_drafts;
begin
  select * into c from campaigns
    where dispatch_state='queued' and status='confirmed'
      and (p_campaign is null or id=p_campaign)
      and not exists(select 1 from email_drafts e where e.campaign_id=campaigns.id
                     and e.status='sending' and e.updated_at>now()-interval '5 minutes')
    order by updated_at,id limit 1 for update skip locked;
  if not found then return; end if;
  perform set_config('app.sending','true',true);
  with stale as (
    update email_drafts set status='uncertain' where campaign_id=c.id and status='sending'
    returning id,owner_id
  ) insert into email_events(owner_id,draft_id,status) select owner_id,id,'uncertain' from stale;
  with opted_out as (
    update email_drafts e set status='suppressed'
    from prospects p join suppressions s on s.owner_id=p.owner_id and s.email=p.email
    where e.prospect_id=p.id and e.campaign_id=c.id and e.status='approved'
    returning e.id,e.owner_id
  ) insert into email_events(owner_id,draft_id,status) select owner_id,id,'suppressed' from opted_out;
  select * into d from email_drafts where campaign_id=c.id and status='approved'
    order by created_at,id limit 1 for update;
  if not found then
    if exists(select 1 from email_drafts where campaign_id=c.id and status in ('failed','uncertain')) then
      update campaigns set dispatch_state='review',dispatch_note='Check recipient outcomes in Email drafts.' where id=c.id;
    else update campaigns set dispatch_state='complete',status='sent' where id=c.id;
    end if;
    return;
  end if;
  update campaigns set updated_at=now() where id=c.id;
  return query update email_drafts set status='sending' where id=d.id returning *;
end $$;

create function record_dispatch(p_draft uuid,p_owner uuid,p_outcome text,p_message text) returns void
language plpgsql security definer set search_path=public as $$
declare campaign uuid;
begin
  if p_outcome not in ('sent','uncertain','suppressed','rejected') then raise exception 'Invalid outcome'; end if;
  select campaign_id into strict campaign from email_drafts where id=p_draft and owner_id=p_owner;
  perform 1 from campaigns where id=campaign for update;
  perform set_config('app.sending','true',true);
  update email_drafts set status=case when p_outcome='rejected' then 'approved' else p_outcome end,
    gmail_message_id=p_message,sent_at=case when p_outcome='sent' then now() end
    where id=p_draft and owner_id=p_owner and status='sending';
  if not found then return; end if;
  insert into email_events(owner_id,draft_id,status,message_id) values(p_owner,p_draft,p_outcome,p_message);
  if p_outcome='rejected' then
    update campaigns set dispatch_state='paused',dispatch_note='Gmail did not accept a message. Check the connection, sender identity and quota, then resume.' where id=campaign;
  end if;
end $$;

alter table payments add column offer_draft_id uuid;
alter table payments add foreign key(offer_draft_id,owner_id) references email_drafts(id,owner_id);
create unique index one_active_offer_order on payments(offer_draft_id)
  where offer_draft_id is not null and status in ('pending','paid');
create function reserve_offer_order(p_owner uuid,p_draft uuid) returns payments
language plpgsql security definer set search_path=public as $$
declare d email_drafts; o payments;
begin
  select * into strict d from email_drafts where id=p_draft and owner_id=p_owner
    and status in ('sent','sending','uncertain') for update;
  select * into o from payments where offer_draft_id=d.id and status in ('pending','paid');
  if not found then
    insert into payments(owner_id,prospect_id,offer_draft_id) values(d.owner_id,d.prospect_id,d.id) returning * into o;
  end if;
  return o;
end $$;
revoke all on function enqueue_campaign(uuid,uuid),next_campaign_email(uuid),record_dispatch(uuid,uuid,text,text),reserve_offer_order(uuid,uuid) from public,anon,authenticated;
grant execute on function enqueue_campaign(uuid,uuid),next_campaign_email(uuid),record_dispatch(uuid,uuid,text,text),reserve_offer_order(uuid,uuid) to service_role;
commit;
