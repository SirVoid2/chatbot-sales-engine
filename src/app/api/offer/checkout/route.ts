import {z} from 'zod';
import {sameOrigin,json,rateLimit,failure} from '@/lib/security';
import {buyOffer} from '@/lib/payments';
import {readOfferToken} from '@/lib/offer-link';
export async function POST(req:Request){try{
  sameOrigin(req);const {token}=z.object({token:z.string().max(200)}).parse(await json(req));
  const {draftId}=readOfferToken(token);await rateLimit('offer:'+draftId,15);
  return Response.json(await buyOffer(token),{headers:{'Cache-Control':'no-store'}});
}catch(error){return failure(error);}}
