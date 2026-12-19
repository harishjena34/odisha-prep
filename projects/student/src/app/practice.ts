import {Component,AfterViewInit,DestroyRef,ElementRef,inject,input,output,signal,computed,viewChild} from '@angular/core';
import type {SupabaseClient} from '@supabase/supabase-js';

export interface TestInfo {
  id:string;title:string;duration_minutes:number;question_count:number;correct_points:number;penalty:number;
}
interface Question { subject:string; question:string; options:string[]; answer?:string; explanation?:string }
interface Attempt {
  id:string; state:'running'|'finished'; remaining_ms:number; title:string; points:number; penalty:number;
  questions:Question[]; answers:Record<number,string>; flags:Record<number,boolean>;
  score:number;correct:number;wrong:number;expired:boolean;
}
@Component({selector:'student-practice',templateUrl:'./practice.html',styleUrl:'./practice.css'})
export class Practice implements AfterViewInit {
  readonly test=input.required<TestInfo>();
  readonly db=input.required<SupabaseClient>();
  readonly exit=output<void>();
  private readonly dialog=viewChild.required<ElementRef<HTMLDialogElement>>('paper');
  private readonly destroyRef=inject(DestroyRef);
  protected readonly attempt=signal<Attempt|null>(null);
  protected readonly busy=signal(false);
  protected readonly error=signal('');
  protected readonly confirm=signal(false);
  protected readonly index=signal(0);
  protected readonly seconds=signal(0);
  protected readonly letters=['A','B','C','D'];
  protected readonly clock=computed(()=>[Math.floor(this.seconds()/60),this.seconds()%60].map(n=>String(n).padStart(2,'0')).join(':'));
  protected readonly answered=computed(()=>Object.keys(this.attempt()?.answers??{}).length);
  protected readonly flagged=computed(()=>Object.keys(this.attempt()?.flags??{}).length);
  private end=0;
  private nextSync=0;
  ngAfterViewInit(){
    this.dialog().nativeElement.showModal();
    const timer=setInterval(()=>this.tick(),300);
    this.destroyRef.onDestroy(()=>clearInterval(timer));
    queueMicrotask(()=>{ if (!this.destroyRef.destroyed) void this.send('status'); });
  }
  private tick(){
    if(this.attempt()?.state!=='running')return;
    const now=performance.now();
    this.seconds.set(Math.max(0,Math.ceil((this.end-now)/1000)));
    if(!this.busy()&&now>=this.nextSync&&!this.seconds()){
      this.nextSync=now+5000;
      queueMicrotask(()=>{ if (!this.destroyRef.destroyed) void this.send('status'); });
    }
  }
  protected jump(n:number){
    this.index.set(n);
    this.dialog().nativeElement.scrollTop=0;
  }
  protected close(){
    if(!this.busy())this.exit.emit();
  }
  protected async send(action:'status'|'begin'|'retry'|'answer'|'flag'|'finish',choice?:string){
    if(this.busy())return;
    const prior=this.attempt();
    const i=this.index();
    this.busy.set(true);
    this.error.set('');
    const started=performance.now();
    try{
      const {data,error}=await this.db().rpc('practice_action',{
        p_test:this.test().id,p_action:action,p_attempt:prior?.id??null,
        p_index:i,p_choice:choice??null,p_flag:action==='flag'?!prior?.flags[i]:null
      }).abortSignal(AbortSignal.timeout(15000));
      if(this.destroyRef.destroyed)return;
      if(error){
        if(error.code==='42501')throw Error('Sign in and save your student profile before starting. Your account must be active.');
        if(error.code==='P0001')throw Error(error.message);
        throw Error('Could not confirm the request. Check your connection and reload saved answers.');
      }
      if(data.state==='new'){this.attempt.set(null);return;}
      const next:Attempt={...data,questions:data.questions??prior?.questions};
      if(!next.questions?.length)throw Error('Questions unavailable. Please reopen this test.');
      if(!prior || prior.id!==next.id || next.state==='finished'){
        this.index.set(0);this.confirm.set(false);this.dialog().nativeElement.scrollTop=0;
      }
      this.attempt.set(next);
      if(next.state==='running'){
        this.end=started+Number(next.remaining_ms);
        this.seconds.set(Math.max(0,Math.ceil((this.end-performance.now())/1000)));
        this.nextSync=performance.now()+500;
      }
    }catch(e){
      this.error.set(e instanceof Error?e.message:'Request failed. Reconnect and reload your answers.');
    }finally{this.busy.set(false);}
  }
}
