import { AvailabilityNotice } from './availability';
import {PaymentHistory} from './payment-history';
import {Component,input,signal,OnInit,PendingTasks,inject} from '@angular/core';
import {DatePipe} from '@angular/common';
import {FormsModule} from '@angular/forms';
import type {SupabaseClient} from '@supabase/supabase-js';

interface Unfinished {plan:string;title:string;amount:number;last:string}
interface Paper {id:string;title:string;live:boolean;paid:boolean}
interface Plan {id:string;title:string;rupees:number;months:number;tests:string[];visible:boolean}
interface Access extends Omit<Plan,'visible'> {
  plan:string;student:string;name:string;requested:string;expires:string|null;state:string;
}
interface Store {tests:Paper[];plans:Plan[];requests:Access[]}

@Component({
 selector:'exam-plans', imports:[AvailabilityNotice,FormsModule,DatePipe,PaymentHistory],templateUrl:'./plans.html',
 styles:`
 :host{display:block;color:#173d35;background:white;border:1px solid #cfe4db;border-radius:18px;padding:clamp(14px,3vw,26px);margin:16px 0 26px;overflow-wrap:anywhere}
 .row,.tiles{display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between}
 .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));align-items:stretch}
 article,form,details{padding:15px;background:#f3f9f6;border:1px solid #dbece5;border-radius:12px;margin:10px 0}
 h3,p{margin:6px 0 10px}p,small{line-height:1.55;color:#45655e}
 summary,button{cursor:pointer;font-weight:700}
 input,select,button{font:inherit;border-radius:8px;padding:10px;border:1px solid #adc9bf;max-width:100%;box-sizing:border-box}
 button{background:#116955;color:white;font-weight:600;border:none}
 button.alt{color:#105c4d;background:#e0f1ec}
 button:disabled{opacity:.6;cursor:default}
 label,small{display:block;margin:9px 0}
 strong{color:#0d6f58} .line{border-top:1px solid #dbece5;padding:9px 0}
 .note{color:#814411;font-weight:600}
 `
})
export class Plans implements OnInit {
 readonly db=input.required<SupabaseClient>();
 readonly admin=input(false);
 readonly store=signal<Store|null>(null);
 readonly busy=signal(false);
 readonly note=signal('');
 readonly verifiedId=signal<string|null>(null);
 title=''; price:number|null=null; months=0; chosen=new Set<string>();
 readonly showPayments=signal(false);
 readonly sandbox=signal(false);
 readonly unfinished=signal<Unfinished[]>([]);
 readonly recoveryWarning=signal('');
 private readonly tasks=inject(PendingTasks);
 readonly checking=signal('');
 ngOnInit(){
   this.tasks.run(()=>this.init());
 }
 private async init(){
   if(!this.admin())await this.checkTester();
   await this.act();
 }
 private async checkTester(){
   try{const {data}=await this.db().rpc('exam_can_manage');this.sandbox.set(data===true)}
   catch{this.sandbox.set(false)}
 }
 private async openOrders(){
   this.recoveryWarning.set('');
   try{
     const {data,error}=await this.db().rpc('cf_open_test_orders');
     if(error || !Array.isArray(data))throw Error();
     this.unfinished.set(data);
   }catch{
     this.unfinished.set([]);
     this.recoveryWarning.set('Recovery list unavailable. Check Step 14 SQL and refresh before retrying.');
   }
 }
 order(id:string){return this.unfinished().find(item=>item.plan===id)}
 retryable(item:Unfinished){return ['FAILED','USER_DROPPED','CANCELLED','VOID'].includes(item.last)}
 async razorpay(p:Plan,action:'start'|'check'){
   if(this.busy() || !this.sandbox() || this.admin())return;
   this.busy.set(true);
   this.checking.set(p.id);
   this.note.set('Checking Razorpay test order…');
   const call=async(op:string,proof:object={})=>{
     const {data,error}=await this.db().functions.invoke('razorpay-test',{body:{...proof,plan:p.id,action:op}});
     if(error || !data)throw Error();
     return data;
   };
   let paid=false;
   try{
     let result=await call(action);
     if(action==='start' && result.state==='checkout'){
       if(result.amount!==p.rupees*100)throw Error();
       const {openTest}=await import('./razorpay-test');
       const proof=await openTest(result);
       if(!proof){
         this.note.set('Checkout closed. Use Check Razorpay if you attempted a test payment.');
         return;
       }
       result=await call('verify',proof);
     }
     paid=result.state==='paid';
     this.note.set(result.state==='missing'?'No open Razorpay test order.':
       'Payment unconfirmed. Use Check Razorpay again shortly.');
   }catch{
     this.note.set('Razorpay check failed. Refresh plans and use Check Razorpay before retrying.');
   }finally{this.busy.set(false)}
   if(paid){
     await this.act();
     if(!this.note())this.note.set('Razorpay test payment verified. No real money taken.');
   }
 }
 async pay(p:Pick<Plan,'id'|'title'>,action:'start'|'check'){
   if(this.busy() || !this.sandbox())return;
   const prior=this.order(p.id);
   if(action==='start' && prior && ['PENDING','SUCCESS'].includes(prior.last))action='check';
   this.busy.set(true);this.checking.set(p.id);this.note.set('Contacting sandbox…');
   const call=async (op:string)=>{
     const {data,error}=await this.db().functions.invoke('cashfree-test',{body:{plan:p.id,action:op}});
     if(error || !data)throw Error();
     return data;
   };
   let activated=false;
   try{
     let result=await call(action);
     if(result.state==='checkout'){
       this.note.set('Test mode · Use simulated payment details only.');
       const {checkout}=await import('./cashfree-test');
       await checkout(result.session);
       this.note.set('Verifying with Cashfree…');
       result=await call('check');
       for(let n=0;result.state==='pending' && n<2;n++){
         await new Promise(resolve=>setTimeout(resolve,1800));
         result=await call('check');
       }
     }
     activated=result.state==='paid';
     this.note.set(result.error || (result.state==='missing'?'No open order. Refresh plans or start Test checkout.':
       result.state==='closed'?'Order expired or closed. Start Test checkout again.':
       'Payment unconfirmed. Check payment again or reopen Test checkout.'));
   }catch{this.note.set('Check login, function deployment and checkout availability. Use Check payment after a payment.')}
   finally{this.busy.set(false)}
   const notice=this.note();
   await this.act();
   if(this.note())return;
   const current=this.order(p.id);
   const granted=this.store()?.requests.some(r=>r.plan===p.id && r.state==='active');
   if(activated || (granted && !current)){
     this.note.set('Access active for '+p.title+'. No real money taken.');
   }else if(current && this.retryable(current)){
     this.note.set('Last payment attempt did not complete. Retry checkout for '+p.title+'.');
   }else this.note.set(notice);
 }
 status(p:Plan){
   return this.store()?.requests.find(r=>(r.plan===p.id || (p.months && r.months)) && ['pending','active'].includes(r.state))?.state;
 }
 names(list:string[]){
   return this.store()?.tests.filter(t=>list.includes(t.id)).map(t=>t.title).join(' • ');
 }
 async act(action=this.admin()?'manage':'browse',id?:string,confirmText?:string){
   if(this.busy() || (confirmText && !window.confirm(confirmText)))return;
   this.busy.set(true); this.note.set('');
   try{
     const args=action==='create'?{p_title:this.title.trim(),p_rupees:this.price,p_months:this.months,p_tests:this.months?[]:[...this.chosen]}:{};
     const {data,error}=await this.db().rpc('plan_action',{p_action:action,p_id:id??null,...args});
     if(error){this.note.set(error.code==='P0001'?error.message:'Check your sign-in and Step 11 database setup. Refresh and try again.');return}
     if(this.sandbox())await this.openOrders();
     this.verifiedId.set(null); this.store.set(data);
     if(action==='create'){this.title='';this.price=null;this.chosen.clear();this.note.set('Draft saved. Select Publish to list it.')}
     else if(action==='request')this.note.set('Request sent for manual review. No payment taken.');
     else if(!['manage','browse'].includes(action))this.note.set('Saved.');
     for(const key of this.chosen)if(!this.store()?.tests.some(t=>t.id===key && t.live && t.paid))this.chosen.delete(key);
   }catch{this.note.set('Connection problem. Refresh to check the latest status.')}
   finally{this.busy.set(false)}
 }
}
