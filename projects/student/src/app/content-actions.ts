import {signal, type WritableSignal} from '@angular/core';
import type {SupabaseClient} from '@supabase/supabase-js';

type Kind='exam'|'question'|'mock'|'plan';
type Action='archive'|'restore'|'delete';
const impact={
  exam:'This hides the exam and its tests from the catalogue. Linked series leave sale. Existing access and results stay available.',
  mock:'This hides the test from the catalogue. Linked series leave sale. Existing access and results stay available.',
  plan:'New purchases stop. Current access and payment history stay available.',
  question:'Current mock papers keep their saved copies.'
};

export class ContentActions {
  readonly archived=signal(false);
  private readonly reasons=signal<Record<string,string>|null>(null);
  constructor(private kind:Kind,private db:()=>SupabaseClient,private busy:WritableSignal<boolean>,
    private refresh:()=>Promise<void>){}

  async check(ids:string[]){
    this.reasons.set(null);
    if(!ids.length)return;
    try{
      const map:Record<string,string>={};
      for(let i=0;i<ids.length;i+=200){
        const {data,error}=await this.db().rpc('manage_content',{
          p_kind:this.kind,p_action:'check',p_ids:ids.slice(i,i+200)
        });
        if(error || !data)return;
        Object.assign(map,data);
      }
      this.reasons.set(map);
    }catch{ /* Keep deletion disabled until a successful refresh. */ }
  }
  reason(id:string){
    const map=this.reasons();
    return map ? map[id] : 'Cannot verify links. Refresh before deleting.';
  }
  async change(action:Action,ids:string[],title:string){
    if(this.busy() || !ids.length || (action==='delete' && ids.some(id=>this.reason(id))))return;
    const warning=action==='delete'?'Permanently delete '+title+'? This cannot be undone.':
      action==='archive'?'Archive '+title+'? '+impact[this.kind]:
      'Restore '+title+'? '+(this.kind==='plan'?'It stays hidden until published.':
      this.kind==='question'?'It returns to the active bank.':'Previously published content and eligible offers can become visible again.');
    if(!window.confirm(warning))return;
    this.busy.set(true);
    let message='';
    try{
      const {data,error}=await this.db().rpc('manage_content',{p_kind:this.kind,p_action:action,p_ids:ids});
      if(error || data?.changed!==ids.length){
        message=error?.code==='P0001'?error.message:'Could not confirm this change. Check admin access and database setup.';
      }
    }catch{message='Connection interrupted. Check the latest status before retrying.';}
    finally{this.busy.set(false);}
    await this.refresh();
    if(message)window.alert(message);
  }
}
