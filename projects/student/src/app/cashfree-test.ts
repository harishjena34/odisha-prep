type SDK=(config:{mode:'sandbox'})=>{checkout:(args:{paymentSessionId:string,redirectTarget:'_modal'})=>Promise<unknown>};
export async function checkout(session:string){
 const client=window as Window & {Cashfree?:SDK};
 if(!client.Cashfree){
  await new Promise<void>((resolve,reject)=>{
   const script=document.createElement('script');
   script.src='https://sdk.cashfree.com/js/v3/cashfree.js';
   script.onload=()=>resolve(); script.onerror=()=>reject(new Error('SDK unavailable'));
   document.head.appendChild(script);
  });
 }
 if(!client.Cashfree)throw Error('Checkout unavailable');
 await client.Cashfree({mode:'sandbox'}).checkout({paymentSessionId:session,redirectTarget:'_modal'});
}
