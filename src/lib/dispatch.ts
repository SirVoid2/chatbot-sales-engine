import {admin,demoState,get,insert,list,rpc,update} from './db';
import {appUrl,mock,externalOperations,required} from './env';
import {MailNotAccepted,OptedOut,sendMail} from './gmail';
import {withPurchaseLink} from './offer-link';
import {Row} from './model';

export async function enqueue(owner:string,campaign:string){
  if(mock()){
    const c=await get('campaigns',campaign,owner);
    if(c.status!=='confirmed')throw Error('Confirm campaign before sending');
    if(!c.dispatch_state||c.dispatch_state==='paused')Object.assign(c,{dispatch_state:'queued',dispatch_note:null});
    return;
  }
  externalOperations();
  for(const name of ['CRON_SECRET','STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','UNSUBSCRIBE_SECRET','TOKEN_ENCRYPTION_KEY','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET'])required(name);
  if(new URL(appUrl()).protocol!=='https:')throw Error('Configure a public HTTPS APP_URL for emailed purchase and unsubscribe links');
  const [profile,connections]=await Promise.all([get('profiles',owner,owner,true),list('gmail_connections',owner,true)]);
  if(!profile.sender_name||!profile.mailing_address||!connections[0]||connections[0].email!==profile.sender_email)throw Error('Connect Gmail and save the matching sender identity and mailing address.');
  await rpc('enqueue_campaign',{p_owner:owner,p_campaign:campaign});
}

async function claim(campaign?:string):Promise<Row|undefined>{
  if(!mock())return (await rpc('next_campaign_email',{p_campaign:campaign??null}) as Row[])[0];
  const state=demoState();
  const c=state.campaigns.find(c=>c.dispatch_state==='queued'&&(!campaign||c.id===campaign));
  if(!c)return;
  const drafts=state.email_drafts.filter(d=>d.campaign_id===c.id&&d.owner_id===c.owner_id);
  if(drafts.some(d=>d.status==='sending'))return;
  const next=drafts.find(d=>d.status==='approved');
  if(next){next.status='sending';return next;}
  c.dispatch_state=drafts.some(d=>d.status==='uncertain')?'review':'complete';
  if(c.dispatch_state==='complete')c.status='sent';
}
type Outcome='sent'|'suppressed'|'rejected'|'uncertain';
async function finish(d:Row,status:Outcome,messageId:string|null){
  if(!mock()){
    await rpc('record_dispatch',{p_owner:d.owner_id,p_draft:d.id,p_outcome:status,p_message:messageId});
    return;
  }
  Object.assign(d,{status:status==='rejected'?'approved':status,gmail_message_id:messageId,sent_at:status==='sent'?new Date().toISOString():null});
  await insert('email_events',d.owner_id,{draft_id:d.id,status,message_id:messageId});
  if(status==='rejected')await update('campaigns',String(d.campaign_id),d.owner_id,{dispatch_state:'paused',dispatch_note:'Check Gmail settings and resume.'});
}
export async function ensureSubscribed(owner:string,email:string){
  if(mock()){
    if(demoState().suppressions.some(s=>s.owner_id===owner&&s.email===email))throw new OptedOut();
  }else{
    const {data,error}=await admin().from('suppressions').select('id').eq('owner_id',owner).eq('email',email).maybeSingle();
    if(error)throw new MailNotAccepted('Could not verify suppression');
    if(data)throw new OptedOut();
  }
}
// One row at a time: a function timeout cannot strand an entire batch.
export async function dispatchBatch(campaign?:string,limit=10,deadline=Date.now()+40000){
  if(!mock())externalOperations();
  let processed=0;
  while(processed<limit&&Date.now()<deadline){
    const draft=await claim(campaign);
    if(!draft)break;
    const p=await get('prospects',String(draft.prospect_id),draft.owner_id,true);
    let outcome:Outcome='sent',messageId:string|null=null;
    try{
      const result=await sendMail(draft.owner_id,String(p.email),String(draft.subject),
        withPurchaseLink(String(draft.body),draft.owner_id,draft.id),true,
        ()=>ensureSubscribed(draft.owner_id,String(p.email)));
      messageId=result.id;
    }catch(error){outcome=error instanceof OptedOut?'suppressed':error instanceof MailNotAccepted?'rejected':'uncertain';}
    await finish(draft,outcome,messageId);
    processed++;
  }
  return {processed};
}
