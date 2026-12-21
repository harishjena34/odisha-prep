import type {TestInfo} from './practice';
import {ContentActions} from './content-actions';
import { AvailabilityNotice } from './availability';
import {PaymentHistory} from './payment-history';
import {Component,output,input,signal,OnInit,PendingTasks,inject} from '@angular/core';
import {DatePipe} from '@angular/common';
import {FormsModule} from '@angular/forms';
import type {SupabaseClient} from '@supabase/supabase-js';

interface Paper {id:string;title:string;live:boolean;paid:boolean}
interface Plan {archived_at?:string|null;id:string;title:string;rupees:number;months:number;tests:string[];visible:boolean}
interface Access extends Omit<Plan,'visible'> {
  plan:string;student:string;name:string;requested:string;expires:string|null;state:string;
}
interface Store {retained?:TestInfo[];tests:Paper[];plans:Plan[];requests:Access[]}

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
 button.danger{background:#ffedeb;color:#962c26}button.danger:disabled{cursor:not-allowed}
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
 readonly openTest=output<TestInfo>();
 listed(data:Store){return data.plans.filter(p=>!!p.archived_at===this.actions.archived());}
 readonly store=signal<Store|null>(null);
 readonly busy=signal(false);
 readonly note=signal('');
 readonly verifiedId=signal<string|null>(null);
 title=''; price:number|null=null; months=0; chosen=new Set<string>();
 readonly showPayments=signal(false);
 readonly sandbox=signal(false);
 private readonly tasks=inject(PendingTasks);
 readonly checking=signal('');
 readonly outcomes=signal<Record<string,string>>({});
 readonly actions=new ContentActions('plan',this.db,this.busy,()=>this.act());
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
       result=proof?await call('verify',proof):await call('check');
     }
     paid=result.state==='paid';
     this.outcomes.update(all=>({...all,[p.id]:result.state}));
     this.note.set(result.state==='missing'?'No open Razorpay test order.':
       result.state==='open'?'No payment attempt recorded yet. Check again if you tried to pay.':
       result.state==='failed'?'Payment failed. You can retry this order.':
       result.state==='pending'?'Payment pending. Do not pay again. Use Check Razorpay shortly.':
       'Payment unconfirmed. Use Check Razorpay again shortly.');
   }catch{
     this.note.set('Razorpay check failed. Refresh plans and use Check Razorpay before retrying.');
   }finally{this.busy.set(false)}
   // A webhook can finish before checkout returns, leaving no open order.
   const notice=this.note();
   await this.act();
   if(this.note())return;
   const active=this.store()?.requests.some(r=>r.plan===p.id && r.state==='active');
   this.note.set(paid?'Razorpay test payment verified. No real money taken.':
     active?'Access is already active for this plan.':notice);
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
     this.verifiedId.set(null); this.store.set(data);
     if(this.admin())await this.actions.check((data as Store).plans.filter(p=>p.archived_at).map(p=>p.id));
     if(action==='create'){this.title='';this.price=null;this.chosen.clear();this.note.set('Draft saved. Select Publish to list it.')}
     else if(action==='request')this.note.set('Request sent for manual review. No payment taken.');
     else if(!['manage','browse'].includes(action))this.note.set('Saved.');
     for(const key of this.chosen)if(!this.store()?.tests.some(t=>t.id===key && t.live && t.paid))this.chosen.delete(key);
   }catch{this.note.set('Connection problem. Refresh to check the latest status.')}
   finally{this.busy.set(false)}
 }
}
