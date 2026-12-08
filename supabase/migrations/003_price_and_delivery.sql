begin;
-- Historical orders retain the amount quoted at checkout. New orders must be $200.
alter table payments drop constraint payments_amount_check;
alter table payments alter column amount set default 20000;
alter table payments add constraint payments_amount_check check(amount in (19900,20000));
create function enforce_order_price() returns trigger language plpgsql set search_path=public as $$
begin
  if tg_op='INSERT' and new.amount<>20000 then raise exception 'New orders cost 20000 cents'; end if;
  if tg_op='UPDATE' and new.amount<>old.amount then raise exception 'An existing purchase price cannot change'; end if;
  return new;
end $$;
create trigger order_price before insert or update of amount on payments for each row execute function enforce_order_price();

-- Pause older unconsumed approvals so revised sales copy can be reviewed.
update campaigns set dispatch_state=null,dispatch_note=null,status='draft',confirmed_at=null
where status in ('approved','confirmed') and not exists
 (select 1 from email_drafts e where e.campaign_id=campaigns.id and e.status in ('sent','sending','uncertain'));
update email_drafts d set status='draft',
  body=replace(replace(d.body,'$199','$200'),'199 USD','200 USD'),
  subject=replace(replace(d.subject,'$199','$200'),'199 USD','200 USD')
where d.status in ('approved','draft') and exists(select 1 from campaigns c where c.id=d.campaign_id and c.status='draft');
update campaigns set dispatch_state='paused',dispatch_note='Price changed. Review any remaining previously quoted offers.'
where status='confirmed' and dispatch_state='queued';

-- Provision the paid assistant with the verified business identity and official
-- contact URL. Only separately reviewed knowledge may expand its answers.
create function provision_contact_assistant() returns trigger language plpgsql set search_path=public as $$
declare business prospects;
begin
  select p.* into strict business from customers c join prospects p on p.id=c.prospect_id and p.owner_id=c.owner_id
    where c.id=new.customer_id and c.owner_id=new.owner_id;
  if business.website !~ '^https?://' then raise exception 'Official website URL required'; end if;
  insert into chatbot_knowledge(owner_id,chatbot_id,content,approved)
    values(new.owner_id,new.id,format('Business name: %s. Official business website: %s. Direct inquiries about unconfirmed services, rates, hours or availability to the official website.',business.name,business.website),true);
  update chatbots set active=true where id=new.id and owner_id=new.owner_id;
  return new;
end $$;
create trigger provision_contact_assistant after insert on chatbots for each row execute function provision_contact_assistant();
commit;
