import { DashboardEmpty } from './dashboard-empty';
import {Component,computed,input,signal,inject,PendingTasks,OnInit} from '@angular/core';
import {DatePipe} from '@angular/common';
import type {SupabaseClient} from '@supabase/supabase-js';

interface Edition {test_id:string;revision:number;title:string;attempts:number}
interface Counts {correct:number;wrong:number;skipped:number;accuracy:number|null}
interface Subject extends Counts {subject:string;questions:number}
interface Point {title:string;finished_at:string;score:number;maximum:number;pct:number;seconds:number}
interface Rank {title:string;revision:number;best:number;position:number;size:number;percentile:number|null}
interface Report extends Counts {
 tests:number;attempts:number;avg_pct:number;avg_marks:number;total_seconds:number;avg_seconds:number;
 timeouts:number;editions:Edition[];subjects:Subject[];recent:Point[];ranking:Rank|null;
}
@Component({selector:'performance-panel',imports:[DashboardEmpty,DatePipe],templateUrl:'./performance-panel.html',styleUrl:'./performance-panel.css'})
export class PerformancePanel implements OnInit {
 readonly db=input.required<SupabaseClient>();
 private tasks=inject(PendingTasks);
 readonly report=signal<Report|null>(null);
 readonly busy=signal(false);
 readonly error=signal('');
 readonly editions=signal<Edition[]>([]);
 readonly selected=signal('');
 readonly active=signal(0);
 readonly top= computed(()=>this.report()?.subjects.filter(s=>s.correct+s.wrong>=5)??[]);
 readonly floor=computed(()=>Math.min(0,...(this.report()?.recent.map(p=>p.pct)??[])));
 readonly baseline=computed(()=>100*(-this.floor())/(100-this.floor()));
 height(pct:number){return Math.abs(pct)*100/(100-this.floor())}
 key(e:Edition){return e.test_id+'_'+e.revision}
 duration(seconds:number){
  const h=Math.floor(seconds/3600),m=Math.floor(seconds/60)%60,s=seconds%60;
  return [h?h+'h':'',m?m+'m':'',s||(!h&&!m)?s+'s':''].filter(Boolean).join(' ');
 }
 ngOnInit(){this.tasks.run(()=>this.load())}
 async load(key=this.selected()){
  if(this.busy())return;
  const edition=this.editions().find(e=>this.key(e)===key);
  this.selected.set(edition?key:'');this.busy.set(true);this.error.set('');this.report.set(null);
  try{
   const {data,error}=await this.db().rpc('my_performance',{p_test:edition?.test_id??null,p_revision:edition?.revision??null});
   if(error||!data){
    this.error.set(error?.code==='42501'?'Save your profile and check that your account is active.':'Could not load results. Check Step 15 SQL and try Refresh.');
    return;
   }
   this.editions.set(data.editions);this.active.set(Math.max(0,data.recent.length-1));this.report.set(data);
  }catch{this.error.set('Connection interrupted. Try Refresh.')}
  finally{this.busy.set(false)}
 }
}
