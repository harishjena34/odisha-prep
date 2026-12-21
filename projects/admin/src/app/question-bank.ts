import {ContentActions} from '../../../student/src/app/content-actions';
import {Component,OnInit,input,output,signal,viewChild} from '@angular/core';
import {FormsModule,NgForm} from '@angular/forms';
import type {SupabaseClient} from '@supabase/supabase-js';
import {fields,header,parseCSV,validate,type Item,type Saved} from './question-data';
const blank=():Item=>({subject:'',chapter:'',language:'English',difficulty:'Medium',question:'',options:['','','',''],answer:'',explanation:''});
@Component({selector:'question-bank',imports:[FormsModule],templateUrl:'./question-bank.html',styleUrl:'./question-bank.css'})
export class QuestionBank implements OnInit {
  readonly db=input.required<SupabaseClient>();
  readonly exam=input.required<{id:string;name:string;subjects:string[]}>();
  readonly back=output<void>();
  readonly backLabel=input('Back to exams');
  private readonly editor=viewChild<NgForm>('editor');
  protected cancel(){
    if(this.preview().length && !window.confirm('Discard this CSV preview without importing questions?'))return;
    if(this.editor()?.dirty && !window.confirm('Discard unsaved question changes?'))return;
    this.reset();
  }
  protected readonly letters=['A','B','C','D'];
  protected readonly rows=signal<Saved[]>([]);
  protected readonly total=signal(0);
  protected readonly busy=signal(false);
  protected error=signal('');
  protected note=signal('');
  protected mode=signal<'list'|'form'|'csv'>('list');
  protected preview=signal<Item[]>([]);
  protected page=0;
  protected archived=false;
  protected selected=new Set<string>();
  protected selectAll(){
    this.selected=new Set(this.rows().filter(q=>!this.archived || !this.actions.reason(q.id)).map(q=>q.id));
  }
  protected changeSelected(){
    return this.actions.change(this.archived?'delete':'archive',[...this.selected],this.selected.size+' selected questions from '+this.exam().name);
  }
  protected filter='';
  protected search='';
  protected draft=blank();
  protected original?:Saved;
  readonly actions=new ContentActions('question',this.db,this.busy,()=>this.load());
  ngOnInit(){ void this.load(); }
  protected reset(){
    this.selected.clear();this.error.set('');this.note.set('');this.preview.set([]);this.mode.set('list');
  }
  protected edit(row?:Saved){
    this.reset();this.original=row;
    if(row){
      const {subject,chapter,language,difficulty,question,options,answer,explanation}=row;
      this.draft={subject,chapter,language,difficulty,question,options:[...options],answer,explanation};
    }else this.draft={...blank(),subject:this.filter||this.exam().subjects[0]||''};
    this.mode.set('form');
  }
  protected async load(page=0){
    this.selected.clear();this.page=page;this.busy.set(true);this.error.set('');this.rows.set([]);this.total.set(0);
    try{
      let req=this.db().from('exam_questions').select('*',{count:'exact'}).eq('exam_id',this.exam().id).eq('archived',this.archived);
      if(this.filter)req=req.eq('subject',this.filter);
      if(this.search.trim())req=req.ilike('question','%'+this.search.trim()+'%');
      const {data,count,error}=await req.order('created_at',{ascending:false}).order('id').range(page*20,page*20+19);
      if(error)throw error;
      this.rows.set(data??[]);
      if(this.archived)await this.actions.check(this.rows().map(q=>q.id));
      this.total.set(count??0);
    }catch{this.error.set('Could not load questions. Check your connection, admin access and Step 6 SQL.');}
    finally{this.busy.set(false);}
  }
  protected template(){
    const a=document.createElement('a');
    a.href='data:text/csv;charset=utf-8,'+encodeURIComponent('\uFEFF'+header+'\r\n');
    a.download='question-template.csv';a.click();
  }
  protected async read(file?:File){
    if(!file || this.busy())return;
    if(this.preview().length && !window.confirm('Replace this CSV preview with a new file?'))return;
    this.preview.set([]);this.error.set('');
    this.busy.set(true);
    try{
      if(file.size>2_000_000)throw Error('Choose a CSV under 2 MB.');
      const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      this.preview.set(parseCSV(text,this.exam().subjects));
    }catch(e){this.error.set((e as Error).message);}
    finally{this.busy.set(false);}
  }
  protected async save(toggle?:Saved){
    if(this.busy())return;
    this.busy.set(true);this.error.set('');this.note.set('');
    try{
      const editing=this.mode()==='form'?this.original:undefined;
      const items=toggle?[]:this.mode()==='csv'?this.preview():[validate(fields(this.draft),this.exam().subjects)];
      if(!toggle&&!items.length)throw Error('Select a CSV with questions first.');
      const table=this.db().from('exam_questions');
      const existing=toggle??editing;
      const request=existing ? table.update(toggle?{archived:!toggle.archived}:items[0])
        .eq('id',existing.id).eq('updated_at',existing.updated_at)
        : table.insert(items.map(q=>({...q,exam_id:this.exam().id})));
      const {data,error}=await request.select('id');
      if(error)throw Error(error.code==='23505'?'Duplicate question. Check active and archived questions. No changes saved.':'Save failed. Check admin access and exam subjects.');
      if(!data?.length)throw Error('No changes saved. Refresh to check the latest version.');
      this.reset();
      this.note.set(toggle?(toggle.archived?'Question restored.':'Question archived.'):editing?'Question updated.':data.length+' question(s) added.');
      this.filter='';this.search='';
      if(!toggle)this.archived=false;
      await this.load();
    }catch(e){this.error.set((e as Error).message);}
    finally{this.busy.set(false);}
  }
}
