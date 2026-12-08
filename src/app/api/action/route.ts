import { requireUser } from "@/lib/auth";
import { act } from "@/lib/engine";
import { failure, json, rateLimit, sameOrigin } from "@/lib/security";
import {after} from 'next/server';
import {dispatchBatch} from '@/lib/dispatch';
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    const owner = await requireUser();
    await rateLimit(`action:${owner}`, 60);
    const input=await json(req);
    const result=await act(owner,input);
    if(input.action==='campaign.launch'){
      after(async()=>{try{await dispatchBatch(input.id,51,Date.now()+90000);}catch{console.error('Campaign dispatch deferred to scheduled worker');}});
    }
    return Response.json(result);
  } catch (e) {
    return failure(e);
  }
}
