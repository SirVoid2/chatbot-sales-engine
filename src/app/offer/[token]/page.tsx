import {notFound} from 'next/navigation';
import {businessOffer} from '@/lib/payments';
import {mock} from '@/lib/env';
import CheckoutButton from './checkout-button';
export const dynamic='force-dynamic';
export const metadata={title:'Business chatbot offer',robots:{index:false,follow:false},referrer:'no-referrer' as const};
export default async function OfferPage({params,searchParams}:{params:Promise<{token:string}>;searchParams:Promise<{checkout?:string}>}){
  const {token}=await params;
  const offer=await businessOffer(token).catch(()=>null);
  if(!offer)notFound();
  const returned=(await searchParams).checkout==='returned';
  return <main className="standalone"><h1>A website chatbot for {String(offer.prospect.name)}</h1>
    <p>A custom assistant that answers questions using business information you approve. Includes a hosted chatbot, an embeddable website widget and installation instructions.</p>
    <h2>$200 USD · one-time payment</h2>
    {returned?<p>Thank you. Once Stripe confirms payment, we’ll email installation instructions to the business contact on this offer.</p>:<CheckoutButton token={token} demo={mock()}/>}</main>;
}
