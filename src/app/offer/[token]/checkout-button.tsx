'use client';
import {useState} from 'react';
export default function CheckoutButton({token,demo}:{token:string;demo:boolean}){
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  return <><button disabled={busy} onClick={async()=>{
    setBusy(true);setMessage('');
    try{
      const response=await fetch('/api/offer/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});
      const data=await response.json();if(!response.ok)throw Error(data.error);
      if(data.url){window.location.assign(data.url);return;}
      setMessage(data.status==='demo'?'Demo order created. The operator can simulate its payment in Payments.':data.status==='paid'?'This offer has already been paid.':'Payment is processing. Delivery follows verified payment.');
    }catch(error){setMessage(error instanceof Error?error.message:'Please try again.');}finally{setBusy(false);}
  }}>{busy?'Opening checkout…':demo?'Preview $200 checkout':'Pay $200 with Stripe'}</button><p role="status">{message}</p></>;
}
