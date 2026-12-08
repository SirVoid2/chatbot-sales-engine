import {createHash,timingSafeEqual} from 'node:crypto';
import {dispatchBatch} from '@/lib/dispatch';
export const dynamic='force-dynamic';
export const maxDuration=120;
export async function GET(req:Request){
  const secret=process.env.CRON_SECRET;
  const digest=(value:string)=>createHash('sha256').update(value).digest();
  if(!secret||!timingSafeEqual(digest(req.headers.get('authorization')||''),digest('Bearer '+secret)))return new Response('Unauthorized',{status:401});
  try{return Response.json(await dispatchBatch(),{headers:{'Cache-Control':'no-store'}});}
  catch{console.error('Campaign worker failed before completion');return new Response('Worker temporarily unavailable',{status:503});}
}
