// Cashfree Payment Gateway sandbox only. Public POST with verified Cashfree signature.
// Never put credentials in this file or log notification bodies.
const env=(key:string)=>Deno.env.get(key)?.trim()||'';
const ack=(status:number)=>new Response(status===200?'OK':'Not processed',{status});
const encoder=new TextEncoder();
async function verify(raw:Uint8Array,ts:string,signature:string,secret:string){
  if(!/^\d{10,16}$/.test(ts)||!/^[A-Za-z0-9+/]{43}=$/.test(signature))return false;
  const stamp=encoder.encode(ts);
  const message=new Uint8Array(stamp.length+raw.length);
  message.set(stamp);message.set(raw,stamp.length);
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  return crypto.subtle.verify('HMAC',key,Uint8Array.from(atob(signature),c=>c.charCodeAt(0)),message);
}
Deno.serve(async(req:Request)=>{
  if(req.method==='GET'||req.method==='HEAD')return ack(200);
  if(req.method!=='POST')return ack(405);
  if(Number(req.headers.get('content-length'))>262144)return ack(413);
  try{
    const secret=env('CASHFREE_SECRET_KEY'), app=env('CASHFREE_APP_ID');
    if(!secret||!app)return ack(503);
    const raw=new Uint8Array(await req.arrayBuffer());
    if(raw.length>262144)return ack(413);
    if(!await verify(raw,req.headers.get('x-webhook-timestamp')||'',req.headers.get('x-webhook-signature')||'',secret))return ack(401);
    let event;
    try{event=JSON.parse(new TextDecoder().decode(raw))}catch{return ack(400)}
    const order=event?.data?.order,payment=event?.data?.payment;
    const ref=order?.order_id;
    // Ignore unrelated merchant orders and dashboard samples.
    if(typeof ref!=='string'||!/^test_[a-f0-9]{32}$/.test(ref))return ack(200);
    const status=payment?.payment_status;
    if(!['SUCCESS','FAILED','USER_DROPPED'].includes(status))return ack(200);
    if(event.type!=='PAYMENT_'+status+'_WEBHOOK')return ack(400);
    const pid=String(payment.cf_payment_id??'');
    if(!/^[A-Za-z0-9_-]{1,80}$/.test(pid))return ack(400);
    const local=ref.slice(5).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
    const key=JSON.parse(env('SUPABASE_SECRET_KEYS')||'{}').default||env('SUPABASE_SERVICE_ROLE_KEY');
    const headers:Record<string,string>={apikey:key,'Content-Type':'application/json'};
    if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;
    async function rpc(commit:boolean){
      const result=await fetch(env('SUPABASE_URL')+'/rest/v1/rpc/cf_webhook_test',{
        method:'POST',headers,signal:AbortSignal.timeout(6000),
        body:JSON.stringify({p_order:local,p_payment:pid,p_status:status,p_commit:commit,p_time:payment.payment_time||null})
      });
      if(!result.ok)throw Error('Retry');
      return result.json();
    }
    const meta=await rpc(false);
    if(['duplicate','ignored'].includes(meta.state))return ack(200);
    if(meta.state!=='known'||order.order_currency!=='INR'||Number(order.order_amount)!==meta.amount)return ack(400);
    if(status==='SUCCESS'){
      if(payment.payment_currency!=='INR'||Number(payment.payment_amount)!==meta.amount)return ack(400);
      const response=await fetch('https://sandbox.cashfree.com/pg/orders/'+ref,{
        headers:{'x-client-id':app,'x-client-secret':secret,'x-api-version':'2025-01-01'},signal:AbortSignal.timeout(7000)
      });
      if(!response.ok)return ack(503);
      const cf=await response.json();
      if(cf.order_id!==ref||cf.customer_details?.customer_id!==meta.customer||cf.order_currency!=='INR'||Number(cf.order_amount)!==meta.amount)return ack(400);
      if(cf.order_status!=='PAID')return ack(503);
    }
    const saved=await rpc(true);
    return ack(['recorded','duplicate'].includes(saved.state)?200:503);
  }catch{return ack(503)}
});
