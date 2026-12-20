import { DashboardEmpty } from './dashboard-empty';
import {Component,input,signal,OnInit} from '@angular/core';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Practice,type TestInfo} from './practice';

interface Row {
  id:string;test_id:string;title:string;started_at:string;finished_at:string|null;
  deadline:string;points:number;penalty:number;score:number|null;right_count:number;
  wrong_count:number;question_count:number;max_score:number;expired:boolean;
}
interface History {items:Row[];total:number;completed:number;accuracy:number|null}
interface Review {
  id:string; answers:Record<number,string>;
  questions:{subject:string;question:string;options:string[];answer:string;explanation:string}[];
}

@Component({selector:'attempt-history',imports:[DashboardEmpty,Practice],templateUrl:'./attempt-history.html',styleUrl:'./attempt-history.css'})
export class AttemptHistory implements OnInit {
  readonly db=input.required<SupabaseClient>();
  protected readonly history=signal<History|null>(null);
  protected readonly review=signal<Review|null>(null);
  protected readonly paper=signal<TestInfo|null>(null);
  protected readonly busy=signal(false);
  protected readonly error=signal('');
  protected readonly letters=['A','B','C','D'];
  protected page=0;
  protected date(value:string){return new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'medium'});}
  ngOnInit(){void this.load();}
  protected async load(page=0){
    if(this.busy())return;
    this.busy.set(true);this.error.set('');this.review.set(null);
    try{
      const {data,error}=await this.db().rpc('my_practice_history',{p_page:page}).abortSignal(AbortSignal.timeout(15000));
      if(error||!data){
        this.error.set(error?.code==='42501'?'Save your profile with an active account to see attempts.':'History unavailable. Check your connection or contact support.');
        this.history.set(null);return;
      }
      this.page=page;this.history.set(data);
    }catch{this.history.set(null);this.error.set('Connection failed. Please retry.');}
    finally{this.busy.set(false);}
  }
  protected async show(row:Row){
    if(this.busy())return;
    const close=this.review()?.id===row.id;
    this.review.set(null);this.error.set('');
    if(close)return;
    this.busy.set(true);
    try{
      const {data,error}=await this.db().rpc('my_practice_review',{p_attempt:row.id}).abortSignal(AbortSignal.timeout(15000));
      if(error||data?.id!==row.id)throw Error();
      this.review.set(data);
    }catch{this.error.set('Review unavailable. Refresh attempts and retry.');}
    finally{this.busy.set(false);}
  }
  protected resume(row:Row){
    this.paper.set({id:row.test_id,title:row.title,duration_minutes:Math.round((Date.parse(row.deadline)-Date.parse(row.started_at))/60000),
      question_count:row.question_count,correct_points:row.points,penalty:row.penalty});
  }
}
