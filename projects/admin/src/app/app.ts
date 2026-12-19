import { PasswordField } from '../../../student/src/app/password-field';
import { PasswordReset } from '../../../student/src/app/password-reset';
import {PaymentHistory} from '../../../student/src/app/payment-history';
import { Plans } from '../../../student/src/app/plans';
import { StudentManager } from './student-manager';
import { ExamManager } from './exam-manager';
import { Component, DestroyRef, inject, signal, HostListener } from '@angular/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseConfig } from '../../../student/src/app/supabase.config';

type Page='Overview'|'Students & results'|'Exams'|'Question bank'|'Mock tests'|'Plans & passes'|'Transactions';
interface Summary {
  profiles:number; active:number; suspended:number; opted_in:number;
  exams:{exam:string;total:number}[];
}
@Component({imports:[PasswordField, PasswordReset,ExamManager,StudentManager,Plans,PaymentHistory],selector:'app-root',templateUrl:'./app.html',styleUrls: ['./app.css', './signin-and-responsive.css']})
export class App {
  protected readonly page=signal<Page>('Overview');
  protected readonly menu=signal(false);
  protected readonly entries:{label:Page;group?:string;icon:string}[]=[
    {label:'Overview',group:'Workspace',icon:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'},
    {label:'Students & results',icon:'M15 21v-2a6 6 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4a4 4 0 0 1 0 7 M18 14q4 1 4 7'},
    {label:'Exams',group:'Content',icon:'M2 6q5-3 10 0 5-3 10 0v14q-5-3-10 0-5-3-10 0z M12 6v14'},
    {label:'Question bank',icon:'M4 3h16v18H4z M9 9a3 3 0 1 1 4 3q-1 0-1 2 M12 17h.1'},
    {label:'Mock tests',icon:'M9 4H5v17h14V4h-4 M9 2h6v5H9z M8 14l3 3 5-6'},
    {label:'Plans & passes',group:'Access & payments',icon:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4z M15 8v1 M15 12v1 M15 16v1'},
    {label:'Transactions',icon:'M2 5h20v14H2z M2 10h20 M6 15h4'}
  ];
  protected readonly library=signal<(number|null)[]>([null,null,null]);
  protected readonly resources:Page[]=['Exams','Question bank','Mock tests'];
  private version=0;
  @HostListener('document:keydown.escape')
  hideMenu(){this.menu.set(false)}
  protected go(target:Page){
    this.menu.set(false);
    if(this.page()===target)return;
    if(document.querySelector('.page form.ng-dirty') && !window.confirm('Leave this page? Unsaved form changes may be lost.'))return;
    this.page.set(target);
    if(target==='Overview')void this.access();
    window.scrollTo(0,0);
    requestAnimationFrame(()=>document.getElementById('page-title')?.focus({preventScroll:true}));
  }
  private async counts(){
    const generation=++this.version;
    const values=await Promise.all(['exam_catalogue','exam_questions','mock_tests'].map(async(table)=>{
      try{
        let query=this.client!.from(table).select('id',{head:true,count:'exact'});
        if(table==='exam_questions')query=query.eq('archived',false);
        const {error,count}=await query;
        return error?null:count;
      }catch{return null}
    }));
    if(this.version===generation && this.stats())this.library.set(values);
  }
  private reset(){
    this.version++;this.library.set([null,null,null]);
    this.stats.set(null);this.page.set('Overview');this.menu.set(false);
  }
  protected client?:SupabaseClient;

  protected readonly stats=signal<Summary|null>(null);
  protected readonly busy=signal(false);
  protected readonly message=signal('');
  protected readonly configured=signal(false);
  protected readonly refreshed=signal('');
  protected readonly resetting = signal(false);
  constructor(){
    const url=supabaseConfig.url.trim().replace(/\/$/,'');
    const key=supabaseConfig.publishableKey.trim();
    if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||!key.startsWith('sb_publishable_'))return;
    this.client=createClient(url,key,{auth:{persistSession:false,detectSessionInUrl:false,storageKey:'odisha-admin'}});
    this.configured.set(true);
    const {data}=this.client.auth.onAuthStateChange((event)=>{
      if(event==='SIGNED_OUT')this.reset();
    });
    inject(DestroyRef).onDestroy(()=>data.subscription.unsubscribe());
  }
  protected async access(event?:Event,form?:HTMLFormElement){
    event?.preventDefault();
    if(!this.client||this.busy())return;
    this.busy.set(true);
    this.message.set('');
    try{
      if(form){
        const info=new FormData(form);
        const {error}=await this.client.auth.signInWithPassword({
          email:String(info.get('email')??'').trim(),password:String(info.get('password')??'')
        });
        if(error) throw new Error('Sign-in failed. Check your email, password and email confirmation.');
        form.reset();
      }
      const {data,error}=await this.client.rpc('exam_admin_overview');
      if(error||!data)throw new Error(error?.code==='42501'?'Admin access required. This account is not approved or has been suspended.':'Dashboard unavailable. Check your connection and the Step 4 SQL setup.');
      this.stats.set(data);
      void this.counts();
      this.refreshed.set(new Date().toLocaleTimeString());
    }catch(error){
      this.reset();
      this.message.set(error instanceof Error?error.message:'Unable to connect. Try again.');
      await this.endSession();
    }finally{this.busy.set(false);}
  }
  private async endSession(){
    try{
      const result=await this.client?.auth.signOut({scope:'local'});
      if(result?.error) window.location.reload();
    }catch{window.location.reload();}
  }
  protected async logout(){
    this.reset();
    this.busy.set(true);
    await this.endSession();
    this.busy.set(false);
  }
}
