import {Component, input, signal, OnInit} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {DatePipe,DecimalPipe} from '@angular/common';
import type {SupabaseClient} from '@supabase/supabase-js';

interface Order {
 id:string; payment:string|null; name:string|null; student:string|null; title:string; months:number;
 amount:number; state:'paid'|'open'|'pending'|'failed'; failures:number; created:string; verified:string|null;

}
interface Report {
 total:number; gross:number; paid:number; open:number; failed:number; pending:number; items:Order[];
}
@Component({
 selector:'payment-history',imports:[FormsModule,DatePipe,DecimalPipe],
 templateUrl:'./payment-history.html',styleUrl:'./payment-history.css'
})
export class PaymentHistory implements OnInit{
 readonly db=input.required<SupabaseClient>();
 readonly admin=input(false);
 readonly data=signal<Report|null>(null);
 readonly note=signal('');
 readonly busy=signal(false);
 readonly page=signal(0);
 term=''; state='all'; from=''; to='';
 private filters={p_state:'all',p_search:'',p_from:null as string|null,p_to:null as string|null};
 ngOnInit(){void this.load()}
 reset(){
  this.term=this.from=this.to='';this.state='all';void this.load();
 }
 async load(page=0,apply=true){
  if(this.busy())return;
  this.note.set('');
  if(apply){
   if(this.from && this.to && this.from>this.to){this.note.set('Choose an end date on or after the start date.');return}
   this.filters={p_search:this.term.trim(),p_state:this.state,p_from:this.from||null,p_to:this.to||null};
  }
  this.busy.set(true);
  try{
   const {data,error}=await this.db().rpc('rzp_test_history',{p_admin:this.admin(),p_page:page,...this.filters});
   if(error || !data){
    this.data.set(null);
    this.note.set(error?.code==='42501'?'Check account permissions and active student profile.':'Cannot load payments. Check Razorpay history setup and sign-in.');
    return;
   }
   this.page.set(page);this.data.set(data);
  }catch{this.data.set(null);this.note.set('Connection failed. Try Refresh.')}
  finally{this.busy.set(false)}
 }
}
