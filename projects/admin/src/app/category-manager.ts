import {Component,computed,input,signal,OnInit} from '@angular/core';
import {FormsModule} from '@angular/forms';
import type {SupabaseClient} from '@supabase/supabase-js';

interface Category {
 id:string;name:string;description:string;sort_order:number;revision:number;linked:number;archived:boolean;
}
type Action='list'|'create'|'edit'|'archive'|'restore'|'delete';

@Component({selector:'category-manager',imports:[FormsModule],
 templateUrl:'./category-manager.html',styleUrls:['./exam-manager.css','./category-manager.css']})
export class CategoryManager implements OnInit {
 readonly db=input.required<SupabaseClient>();
 readonly rows=signal<Category[]>([]);
 readonly archived=signal(false);
 readonly shown=computed(()=>this.rows().filter(c=>c.archived===this.archived()));
 readonly busy=signal(false);
 readonly error=signal('');
 readonly note=signal('');
 readonly editing=signal(false);
 current?:Category;
 name='';description='';order:number|null=10;

 ngOnInit(){void this.run('list');}
 edit(row?:Category){
  this.current=row;
  this.name=row?.name??'';
  this.description=row?.description??'';
  this.order=row?.sort_order??Math.min(9999,Math.max(0,...this.rows().map(c=>c.sort_order))+10);
  this.note.set('');this.error.set('');this.editing.set(true);
 }
 cancel(dirty:boolean){
  if(dirty && !window.confirm('Discard unsaved category changes?'))return;
  this.error.set('');this.editing.set(false);
 }
 async run(action:Action,row?:Category){
  if(this.busy())return;
  if(action==='archive' && !window.confirm('Archive '+row?.name+'? It leaves the filters and new exam dropdown. Published exams stay in All exams.'))return;
  if(action==='restore' && !window.confirm('Restore '+row?.name+' to student filters and the exam dropdown?'))return;
  if(action==='delete' && (!row?.archived || row.linked || !window.confirm('Permanently delete '+row.name+'? This cannot be undone.')))return;
  this.busy.set(true);this.error.set('');this.note.set('');
  try{
   const fields=action==='edit'||action==='create'?{p_name:this.name.trim(),p_description:this.description.trim(),p_order:this.order}:{};
   const {data,error}=await this.db().rpc('admin_categories',{p_action:action,p_id:row?.id??null,p_revision:row?.revision??null,...fields});
   if(error||!Array.isArray(data)){
    this.error.set(error?.code==='P0001'?error.message:'Unable to load or save categories. Check administrator access and migration 24.');
    return;
   }
   this.rows.set(data);this.editing.set(false);
   if(action==='create')this.archived.set(false);
   this.note.set(({list:'',create:'Category added.',edit:'Category saved.',archive:'Category archived.',restore:'Restored to active categories.',delete:'Category permanently deleted.'})[action]);
  }catch{this.error.set('Connection interrupted. Refresh to check the current list.');}
  finally{this.busy.set(false);}
 }
}
