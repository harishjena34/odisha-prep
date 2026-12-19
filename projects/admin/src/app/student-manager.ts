import { Component, OnInit, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { SupabaseClient } from '@supabase/supabase-js';

interface Person {
  id:string;full_name:string;district:string|null;target_exam:string|null;
  account_status:'active'|'suspended';protected_admin:boolean;
}
interface Student extends Person {completed:number}
interface Profile extends Person {
  preferred_language:string|null;mobile:string;whatsapp_opt_in:boolean;updated_at:string;
}
interface Attempt {
  id:string;student_id:string;full_name:string;title:string;started_at:string;state:string;
  score:number|null;max_score:number;right_count:number;wrong_count:number;question_count:number;
}
interface Results {items:Attempt[];profile:Profile|null;total:number;completed:number;accuracy:number|null}
type Mode='students'|'results'|'profile';
@Component({selector:'student-manager',imports:[FormsModule],templateUrl:'./student-manager.html',styleUrl:'./student-manager.css'})
export class StudentManager implements OnInit {
  readonly db=input.required<SupabaseClient>();
  readonly changed=output<void>();
  readonly denied=output<void>();
  protected readonly people=signal<Student[]>([]);
  protected readonly results=signal<Results|null>(null);
  protected readonly busy=signal(false);
  protected readonly error=signal('');
  protected readonly note=signal('');
  protected readonly total=signal(0);
  protected readonly mode=signal<Mode>('students');
  protected query='';protected status='all';protected page=0;
  protected confirm=signal(false);protected reason='';
  private searched='';private filtered='all';private student:string|null=null;
  private previous:{mode:Mode;query:string;status:string;page:number}|null=null;
  ngOnInit(){void this.load();}
  protected date(v:string){return new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST';}
  protected switchTo(mode:Mode){
    if(this.busy())return;
    this.previous=null;this.student=null;this.mode.set(mode);
    this.query='';this.status='all';void this.load();
  }
  protected open(id:string){
    if(this.busy())return;
    this.previous={mode:this.mode(),query:this.searched,status:this.filtered,page:this.page};
    this.student=id;this.query='';this.status='all';this.mode.set('profile');void this.load();
  }
  protected back(){
    if(!this.previous||this.busy())return;
    const old=this.previous;
    this.previous=null;this.student=null;
    this.mode.set(old.mode);this.query=old.query;this.status=old.status;
    void this.load(old.page);
  }
  protected next(page:number){
    this.query=this.searched;this.status=this.filtered;void this.load(page);
  }
  protected async load(page=0){
    if(this.busy())return;
    this.busy.set(true);this.note.set('');this.error.set('');this.confirm.set(false);
    this.people.set([]);this.results.set(null);this.total.set(0);
    this.page=page;this.searched=this.query.trim();this.filtered=this.status;
    try {
      const students=this.mode()==='students';
      const params={p_page:page,p_search:this.searched};
      const req=students?this.db().rpc('admin_students',{...params,p_status:this.status})
        :this.db().rpc('admin_results',{...params,p_student:this.student});
      const {data,error}=await req.abortSignal(AbortSignal.timeout(15000));
      if(error?.code==='42501'){this.denied.emit();return;}
      if(error||!data)throw Error();
      this.total.set(data.total);
      if(students)this.people.set(data.items);
      else this.results.set(data);
    }catch{this.error.set('Could not load records. Check your connection and Step 10 SQL setup.');}
    finally{this.busy.set(false);}
  }
  protected async change(p:Profile){
    if(this.busy()||!this.confirm()||p.protected_admin||this.student!==p.id)return;
    const reason=this.reason.trim();
    if(reason.length<3||reason.length>250){this.error.set('Enter a reason of 3 to 250 characters.');return;}
    const target=p.account_status==='active'?'suspended':'active';
    this.busy.set(true);this.error.set('');this.note.set('');
    try{
      const {error}=await this.db().rpc('admin_student_status',{p_student:p.id,p_version:p.updated_at,p_status:target,p_reason:reason})
        .abortSignal(AbortSignal.timeout(15000));
      if(error)throw Error();
    }catch{
      this.error.set('Change not confirmed. Refresh the profile to check its status before retrying.');
      this.confirm.set(false);this.busy.set(false);return;
    }
    this.changed.emit();this.busy.set(false);
    await this.load();
    if(!this.error())this.note.set('Status updated to '+target+'.');
  }
}
