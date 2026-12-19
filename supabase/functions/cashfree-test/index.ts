// Sandbox only. History sync accepts a local UUID after authentication. The server constructs the Cashfree reference.
const cors = {
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
  'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Cache-Control':'no-store'
};
const reply=(value:unknown,status=200)=>Response.json(value,{headers:cors,status});
const env=(key:string)=>Deno.env.get(key) ?? '';
const timed=(url:string,init:RequestInit)=>fetch(url,{...init,signal:AbortSignal.timeout(12000)});
class Notice extends Error {}
Deno.serve(async (req:Request)=>{
  if(req.method==='OPTIONS') return new Response(null,{headers:cors});
  if(req.method!=='POST')return reply({error:'POST required'},405);
  try {
    const base=env('SUPABASE_URL');
    const key=JSON.parse(env('SUPABASE_SECRET_KEYS')||'{}').default || env('SUPABASE_SERVICE_ROLE_KEY');
    const pub=JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS')||'{}').default || env('SUPABASE_ANON_KEY');
    const auth=req.headers.get('Authorization')||'';
    if(!/^Bearer \S+$/i.test(auth))return reply({error:'Sign in'},401);
    const user=await timed(base+'/auth/v1/user',{headers:{apikey:pub,Authorization:auth}});
    if(!user.ok)return reply({error:'Sign in again'},401);
    const uid=(await user.json()).id;
    const {plan,action,orderKey}=await req.json();
    const target=action==='sync'?orderKey:plan;
    if(!uid || typeof target!=='string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(target) || !['start','check','sync'].includes(action))
      return reply({error:'Invalid request'},400);
    const cfHeaders={'x-client-id':env('CASHFREE_APP_ID').trim(),'x-client-secret':env('CASHFREE_SECRET_KEY').trim(),
      'x-api-version':'2025-01-01','Content-Type':'application/json'};
    if(!cfHeaders['x-client-id'] || !cfHeaders['x-client-secret'])throw new Notice('Missing Cashfree test secrets.');
    async function rpc(step:string,id?:string){
      const headers:Record<string,string>={apikey:key,'Content-Type':'application/json'};
      if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;
      const r=await timed(base+'/rest/v1/rpc/cf_test_order',{method:'POST',headers,body:JSON.stringify({
        p_student:uid,p_plan:plan,p_step:step,p_order:id??null
      })});
      const result=await r.json();
      if(!r.ok)throw new Notice(result.code==='P0001'?result.message:'Check Step 12 SQL and server configuration.');
      return result;
    }
    async function syncAttempts(id:string){
      const headers:Record<string,string>={apikey:key,'Content-Type':'application/json'};
      if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key;
      async function details(rows?:unknown[]){
        const result=await timed(base+'/rest/v1/rpc/cf_test_details',{method:'POST',headers,
          body:JSON.stringify({p_actor:uid,p_order:id,p_rows:rows??null})});
        if(!result.ok)throw new Notice('Check admin access and Step 13 database setup.');
        return result.json();
      }
      const meta=await details();
      const r=await fetch('https://sandbox.cashfree.com/pg/orders/'+encodeURIComponent(meta.id)+'/payments',
        {headers:cfHeaders,signal:AbortSignal.timeout(6000)});
      if(!r.ok)throw new Notice('Cashfree attempt list unavailable. Retry later.');
      const list=await r.json();
      if(!Array.isArray(list))throw new Notice('Unexpected response. Retry later.');
      const rows=list.map(x=>{
        if(x.order_id!==meta.id || x.order_currency!=='INR' || Number(x.order_amount)!==meta.amount ||
          !x.cf_payment_id || !x.payment_time || !x.payment_status)throw new Notice('Attempt details did not match. No changes made.');
        return {payment_id:String(x.cf_payment_id),status:x.payment_status,attempted:x.payment_time};
      });
      await details(rows);
      return {state:'synced',count:rows.length};
    }
    if(action==='sync')return reply(await syncAttempts(orderKey));
    const order=await rpc(action);
    if(order.state==='missing')return reply({state:'missing'});
    const api='https://sandbox.cashfree.com/pg/orders';
    const oid='test_'+order.id.replaceAll('-','');
    const customer=uid.replaceAll('-','');
    let response=order.state==='new'?null:await timed(api+'/'+oid,{headers:cfHeaders});
    if(action==='start' && (!response || response.status===404)){
      response=await timed(api,{method:'POST',headers:{...cfHeaders,'x-idempotency-key':order.id},
        body:JSON.stringify({order_id:oid,order_amount:order.amount,order_currency:'INR',
          customer_details:{customer_id:customer,customer_phone:'9999999999'}})});
    }
    if(!response?.ok) throw new Notice(response?.status===401?'Check Cashfree sandbox credentials.':'Cashfree order unavailable. Retry Test checkout.');
    const cf=await response.json();
    if(cf.order_id!==oid || cf.order_currency!=='INR' || Number(cf.order_amount)!==order.amount ||
      cf.customer_details?.customer_id!==customer)throw new Notice('Order mismatch. Access blocked.');
    const settled=cf.order_status==='PAID'?'paid':['EXPIRED','TERMINATED'].includes(cf.order_status)?'close':null;
    // Reporting never decides access. Complete the original verification before optional logging.
    const result=settled?await rpc(settled,order.id):null;
    if(action==='check' || settled){
      try{await syncAttempts(order.id)}catch{ /* Admin can refresh this order later. */ }
    }
    if(result)return reply(result);
    if(action==='start' && cf.order_status==='ACTIVE' && cf.payment_session_id)
      return reply({state:'checkout',session:cf.payment_session_id});
    return reply({state:'pending'});
  }catch(e){return reply({error:e instanceof Notice?e.message:'Could not verify. Use Check payment to try again.'});}
});
