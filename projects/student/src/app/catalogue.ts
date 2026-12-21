import {Injectable,signal} from '@angular/core';
import {supabaseConfig} from './supabase.config';

export type Category = string;
interface Filter {name:string;description:string}
interface Exam {
  mock_tests:{id:string;created_at?:string;title:string;duration_minutes:number;question_count:number;correct_points:number;penalty:number;requires_access:boolean}[];
  id:string; name:string; category:Category; subtitle:string; subjects:string[]; color:string;
}
@Injectable({providedIn:'root'})
export class Catalogue {
  readonly categories=signal<Filter[]>([]);
  readonly exams=signal<Exam[]>([]);
  readonly status=signal<'loading'|'ready'|'failed'>('loading');
  constructor(){void this.load();}
  async load(){
    this.status.set('loading');
    this.exams.set([]);
    try{
      const url=supabaseConfig.url.trim().replace(/\/$/,'');
      const key=supabaseConfig.publishableKey.trim();
      if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||!key.startsWith('sb_publishable_'))throw Error();
      const options={headers:{apikey:key},cache:'no-store' as const,signal:AbortSignal.timeout(15000)};
      const filters=fetch(url+'/rest/v1/exam_categories?select=name,description&order=sort_order.asc,name.asc',options)
        .then(async res=>res.ok?await res.json() as Filter[]:null).catch(()=>null);
      const res=await fetch(url+'/rest/v1/exam_catalogue?select=id,name,category,subtitle,subjects,mock_tests(id,created_at,title,duration_minutes,question_count,correct_points,penalty,requires_access)&mock_tests.published=eq.true&published=eq.true&order=name.asc',options);
      if(!res.ok)throw Error();
      const data:Exam[]=await res.json();
      const list=await filters;
      this.categories.set(list??[]);
      this.exams.set(data.map(x=>({...x,color:x.category==='Teaching'?'green':'blue'})));
      this.status.set('ready');
    }catch{this.status.set('failed');}
  }
}
