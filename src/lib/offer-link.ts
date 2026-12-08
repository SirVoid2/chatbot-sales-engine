import {createHmac,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {appUrl,mock,required} from './env';

function signature(payload:string){
  return createHmac('sha256',mock()?'fictional-local-offer':required('UNSUBSCRIBE_SECRET'))
    .update('business-purchase:v1:'+payload).digest('base64url');
}
export function offerToken(owner:string,draft:string){
  const payload=owner+'.'+draft;
  return payload+'.'+signature(payload);
}
export function readOfferToken(token:string){
  const parts=token.split('.');
  if(parts.length!==3||!z.uuid().safeParse(parts[0]).success||!z.uuid().safeParse(parts[1]).success)throw Error('Invalid offer');
  const supplied=Buffer.from(parts[2]),expected=Buffer.from(signature(parts[0]+'.'+parts[1]));
  if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))throw Error('Invalid offer');
  return {owner:parts[0],draftId:parts[1]};
}
export function offerUrl(owner:string,draftId:string){return new URL('/offer/'+offerToken(owner,draftId),appUrl()).href;}
export function withPurchaseLink(body:string,owner:string,draftId:string){return body+'\n\nOrder your custom website chatbot ($200 USD, one time):\n'+offerUrl(owner,draftId);}
