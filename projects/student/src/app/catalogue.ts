import {Injectable,signal} from '@angular/core';
import {supabaseConfig} from './supabase.config';

export type Category = 'Teaching' | 'Government';
interface Exam {
  id:string; name:string; category:Category; subtitle:string; subjects:string[]; color:string;
}
@Injectable({providedIn:'root'})
export class Catalogue {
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
      const res=await fetch(url+'/rest/v1/exam_catalogue?select=id,name,category,subtitle,subjects&published=eq.true&order=name.asc',{
        headers:{apikey:key},cache:'no-store',signal:AbortSignal.timeout(15000)
      });
      if(!res.ok)throw Error();
      const data:Exam[]=await res.json();
      this.exams.set(data.map(x=>({...x,color:x.category==='Teaching'?'green':'blue'})));
      this.status.set('ready');
    }catch{this.status.set('failed');}
  }
}
