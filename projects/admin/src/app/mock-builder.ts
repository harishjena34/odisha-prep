import {ContentActions} from '../../../student/src/app/content-actions';
import {Component,input,output,signal,OnInit} from '@angular/core';
import {QuestionBank} from './question-bank';
import {FormsModule} from '@angular/forms';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Saved} from './question-data';

interface Test {
  archived_at?:string|null;
  id:string; title:string; duration_minutes:number; correct_points:number;
  penalty:number; published:boolean; revision:number; question_count:number;
}
@Component({selector:'mock-builder',imports:[FormsModule,QuestionBank],templateUrl:'./mock-builder.html',styleUrl:'./mock-builder.css'})
export class MockBuilder implements OnInit {
  readonly db=input.required<SupabaseClient>();
  readonly exam=input.required<{id:string;name:string;subjects:string[];published:boolean}>();
  readonly back=output<void>();
  protected readonly inBank=signal(false);
  protected readonly emptyBank=signal(false);
  private initial='';
  private snapshot(){
    return JSON.stringify([this.title,this.minutes,this.correct,this.penalty,this.chosen().map(q=>q.id)]);
  }
  protected dirty(){return this.mode()==='edit' && this.snapshot()!==this.initial;}
  protected cancel(){
    if(!this.dirty() || window.confirm('Discard unsaved mock test changes?'))this.refresh();
  }
  protected returnFromBank(){
    this.inBank.set(false);
    this.filter=''; this.search='';
    this.find();
  }
  protected mode=signal<'list'|'edit'|'preview'>('list');
  protected tests=signal<Test[]>([]);
  protected chosen=signal<Saved[]>([]);
  protected available=signal<Saved[]>([]);
  protected busy=signal(false);
  protected error=signal('');
  protected notice=signal('');
  protected title=''; protected minutes=5; protected correct=1; protected penalty=0;
  protected filter='';protected search='';protected page=0;protected count=0;
  protected current?:Test;
  protected letters=['A','B','C','D'];
  readonly actions=new ContentActions('mock',this.db,this.busy,()=>this.run(()=>this.list()));
  ngOnInit(){void this.run(()=>this.list());}
  protected async run(task:()=>Promise<void>){
    if(this.busy())return;
    this.busy.set(true);this.error.set('');this.notice.set('');
    try{await task();}
    catch(e:any){
      this.error.set(e?.code==='23505'?'This test name is in use. Choose another name.':
        e?.code==='P0001'? e.message : e instanceof Error?e.message:'Action failed. Check your admin access, connection and Step 7 SQL.');
    }finally{this.busy.set(false);}
  }
  protected refresh(){void this.run(()=>this.list());}
  private async list(){
    this.mode.set('list');this.tests.set([]);this.chosen.set([]);this.current=undefined;
    const {data,error}=await this.db().from('mock_tests').select('*').eq('exam_id',this.exam().id).order('created_at',{ascending:false});
    if(error)throw error;
    this.tests.set(data??[]);
    await this.actions.check(this.tests().filter(t=>t.archived_at).map(t=>t.id));
  }
  protected listed(){return this.tests().filter(t=>!!t.archived_at===this.actions.archived());}
  protected open(test?:Test,preview=false){void this.run(async()=>{
    this.current=test;this.title=test?.title??'';this.minutes=test?.duration_minutes??5;
    this.correct=test?.correct_points??1;this.penalty=test?.penalty??0;
    this.chosen.set([]);this.search='';this.filter='';
    if(test){
      const {data,error}=await this.db().from('mock_test_items').select('snapshot').eq('test_id',test.id).order('position');
      if(error)throw error;
      if(data?.length!==test.question_count)throw Error('Incomplete preview. Refresh tests and try again.');
      this.chosen.set(data.map(row=>row.snapshot));
    }
    if(!preview)await this.fetchPage(0);
    this.initial=this.snapshot();
    this.mode.set(preview?'preview':'edit');
  });}
  protected find(page=0){void this.run(()=>this.fetchPage(page));}
  private async fetchPage(page:number){
    const unfiltered=!this.filter && !this.search.trim();
    let query=this.db().from('exam_questions').select('*',{count:'exact'}).eq('exam_id',this.exam().id).eq('archived',false);
    if(this.filter)query=query.eq('subject',this.filter);
    if(this.search.trim())query=query.ilike('question','%'+this.search.trim()+'%');
    const {data,count,error}=await query.order('created_at',{ascending:false}).order('id').range(page*20,page*20+19);
    if(error)throw error;
    this.emptyBank.set(unfiltered && page===0 && !data?.length);
    this.available.set(data??[]);this.page=page;this.count=count??0;
  }
  protected selected(q:Saved){return this.chosen().some(x=>x.id===q.id);}
  protected toggle(q:Saved){
    this.chosen.update(rows=>this.selected(q)?rows.filter(x=>x.id!==q.id):[...rows,q]);
  }
  protected move(i:number,by:number){
    const rows=[...this.chosen()];
    if(!rows[i+by])return;
    [rows[i],rows[i+by]]=[rows[i+by],rows[i]];
    this.chosen.set(rows);
  }
  protected save(){void this.run(async()=>{
    if(!this.title.trim()||!this.chosen().length)throw Error('Enter a title and select at least one question.');
    const {error}=await this.db().rpc('save_mock_draft',{
      p_exam:this.exam().id,p_title:this.title.trim(),p_minutes:this.minutes,p_correct:this.correct,p_penalty:this.penalty,
      p_questions:this.chosen().map(q=>q.id),p_id:this.current?.id??null,p_revision:this.current?.revision??null
    });
    if(error)throw error;
    await this.list();this.notice.set('Draft saved. Preview it before publishing.');
  });}
  protected publish(test:Test){void this.run(async()=>{
    const {error}=await this.db().rpc('publish_mock',{p_id:test.id,p_revision:test.revision,p_publish:!test.published});
    if(error)throw error;
    await this.list();this.notice.set(test.published?'Test unpublished.':'Published. Refresh exams in the student portal.');
  });}
}
