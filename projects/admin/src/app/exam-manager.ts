import {ContentActions} from '../../../student/src/app/content-actions';
import { MockBuilder } from './mock-builder';
import { QuestionBank } from './question-bank';
import {Component, input, signal, OnInit, computed} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type {SupabaseClient} from '@supabase/supabase-js';

interface Exam {
  archived_at?:string|null;
  id:string; name:string; category:string; subtitle:string; subjects:string[]; published:boolean;
}
@Component({
  selector:'exam-manager', imports:[FormsModule,QuestionBank,MockBuilder],
  templateUrl:'./exam-manager.html',styleUrl:'./exam-manager.css'
})
export class ExamManager implements OnInit {
  readonly db=input.required<SupabaseClient>();
  readonly view=input<'Exams'|'Question bank'|'Mock tests'>('Exams');
  protected readonly term=signal('');
  protected readonly visible=computed(()=>{
    const q=this.term().trim().toLowerCase();
    return this.rows().filter(e=>!!e.archived_at===(this.view()==='Exams' && this.actions.archived()) && [e.name,e.category,...e.subjects].join(' ').toLowerCase().includes(q));
  });
  protected tests=signal<Exam|null>(null);
  protected bank=signal<Exam|null>(null);
  protected rows=signal<Exam[]>([]);
  protected error=signal('');
  protected notice=signal('');
  protected loading=signal(false);
  protected editing=signal(false);
  protected current:Exam|null=null;
  protected name=''; protected category='';
  protected categories=signal<string[]>([]); protected subtitle=''; protected topics='';
  readonly actions=new ContentActions('exam',this.db,this.loading,()=>this.load());
  ngOnInit(){void this.load();}
  protected async edit(row?:Exam) {
    this.current=row??null;this.name=row?.name??'';this.category=row?.category??'';
    this.subtitle=row?.subtitle??'';this.topics=row?.subjects.join(', ')??'';
    this.error.set('');this.notice.set('');this.categories.set([]);this.editing.set(true);this.loading.set(true);
    try{
      const {data,error}=await this.db().from('exam_categories').select('name').order('sort_order').order('name');
      if(error)throw error;
      this.categories.set((data??[]).map(c=>c.name));
      if(!row && !this.categories().length)this.error.set('Add or restore a category in Categories first.');
    }catch{this.error.set('Unable to load categories. Check migration 24 and reopen the editor.');}
    finally{this.loading.set(false);}
  }
  protected cancelEdit(dirty:boolean){
    if(dirty && !window.confirm('Discard unsaved exam changes?'))return;
    this.editing.set(false);
    this.error.set('');
  }
  protected async load(){
    this.loading.set(true);this.error.set('');
    try{
      const {data,error}=await this.db().from('exam_catalogue').select('*').order('name');
      if(error)throw error;
      this.rows.set(data??[]);
      const archived=this.rows().filter(e=>e.archived_at).map(e=>e.id);
      if(archived.length)await this.actions.check(archived);
    }catch{this.rows.set([]);this.error.set('Could not load exams. Check the connection and Step 5 SQL setup.');}
    finally{this.loading.set(false);}
  }
  protected async save(toggle?:Exam){
    if(this.loading())return;
    this.error.set('');this.notice.set('');
    const fields={name:this.name.trim(),category:this.category,subtitle:this.subtitle.trim(),
      subjects:[...new Set(this.topics.split(',').map(t=>t.trim()).filter(Boolean))]};
    if(!toggle && (!fields.category||!fields.name||!fields.subtitle||fields.subjects.length>50)){
      this.error.set('Enter a name, description and up to 50 subjects.');return;
    }
    this.loading.set(true);
    try{
      const table=this.db().from('exam_catalogue');
      const request=toggle ? table.update({published:!toggle.published}).eq('id',toggle.id).eq('published',toggle.published) :
        this.current ? table.update(fields).eq('id',this.current.id) : table.insert(fields);
      const {error}=await request.select('id').single();
      if(error){this.error.set(error.code==='P0001'?error.message:error.code==='23505'?'This exam name already exists.':'Could not save. Check admin access or refresh and retry.');return;}
      this.editing.set(false);
      this.notice.set(toggle ? (toggle.published?'Exam unpublished.':'Exam published. Refresh the student portal to see it.') : this.current?'Changes saved.':'Draft saved. Select Publish when ready.');
      await this.load();
    }catch{this.error.set('Connection error. Refresh before trying again.');}
    finally{this.loading.set(false);}
  }
}
