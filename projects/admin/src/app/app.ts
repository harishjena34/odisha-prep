import { PasswordField } from '../../../student/src/app/password-field';
import { PasswordReset } from '../../../student/src/app/password-reset';
import {PaymentHistory} from '../../../student/src/app/payment-history';
import { Plans } from '../../../student/src/app/plans';
import { StudentManager } from './student-manager';
import { CategoryManager } from './category-manager';
import { ExamManager } from './exam-manager';
import { Component, PendingTasks, DestroyRef, inject, signal, HostListener } from '@angular/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseConfig } from '../../../student/src/app/supabase.config';

type Page='Overview'|'Students & results'|'Categories'|'Exams'|'Question bank'|'Mock tests'|'Plans & passes'|'Transactions';
interface Summary {
  profiles:number; active:number; suspended:number; opted_in:number;
  exams:{exam:string;total:number}[];
}
@Component({imports:[PasswordField, PasswordReset,CategoryManager,ExamManager,StudentManager,Plans,PaymentHistory],selector:'app-root',templateUrl:'./app.html',styleUrls: ['./app.css', './signin-and-responsive.css']})
export class App {
  protected readonly page=signal<Page>('Overview');
  protected readonly menu=signal(false);
  protected readonly entries:{label:Page;group?:string;icon:string}[]=[
    {label:'Overview',group:'Workspace',icon:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'},
    {label:'Students & results',icon:'M15 21v-2a6 6 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4a4 4 0 0 1 0 7 M18 14q4 1 4 7'},
    {label:'Categories',group:'Content',icon:'M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v5H3z M14 15h7v5h-7z'},
    {label:'Exams',icon:'M2 6q5-3 10 0 5-3 10 0v14q-5-3-10 0-5-3-10 0z M12 6v14'},
    {label:'Question bank',icon:'M4 3h16v18H4z M9 9a3 3 0 1 1 4 3q-1 0-1 2 M12 17h.1'},
    {label:'Mock tests',icon:'M9 4H5v17h14V4h-4 M9 2h6v5H9z M8 14l3 3 5-6'},
    {label:'Plans & passes',group:'Access & payments',icon:'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4z M15 8v1 M15 12v1 M15 16v1'},
    {label:'Transactions',icon:'M2 5h20v14H2z M2 10h20 M6 15h4'}
  ];
  protected readonly resources = [
    {label:'Exams', page:'Exams', table:'exam_catalogue'},
    {label:'Total questions', page:'Question bank', table:'exam_questions'},
    {label:'Published mocks', page:'Mock tests', table:'mock_tests', published:true},
    {label:'Draft mocks', page:'Mock tests', table:'mock_tests', published:false}
  ] as const;
  protected readonly library=signal<(number|null)[]>(this.resources.map(()=>null));
  protected resourceIcon(page:Page){return this.entries.find(item=>item.label===page)?.icon;}
  private pending(){
    return !!document.querySelector('.page form.ng-dirty:not(.skip-form-guard), .page [data-unsaved]');
  }
  @HostListener('window:beforeunload',['$event'])
  warnOnExit(event:BeforeUnloadEvent){
    if(this.pending()){ event.preventDefault(); event.returnValue=true; }
  }
  private mayLeave(){
    return !this.pending() || window.confirm('Discard unsaved changes or an unimported CSV preview?');
  }
  private version=0;
  @HostListener('document:keydown.escape')
  hideMenu(){this.menu.set(false)}
  protected go(target:Page){
    this.menu.set(false);
    if(this.page()===target)return;
    if(!this.mayLeave())return;
    this.page.set(target);
    try { this.tab?.setItem(this.pageKey,target); } catch { /* Navigation still works. */ }
    if(target==='Overview')void this.access();
    window.scrollTo(0,0);
    requestAnimationFrame(()=>document.getElementById('page-title')?.focus({preventScroll:true}));
  }
  private async counts(){
    const generation=++this.version;
    const values=await Promise.all(this.resources.map(async(resource)=>{
      const {table}=resource;
      try{
        let query=this.client!.from(table).select('id',{head:true,count:'exact'});
        if(table==='exam_questions')query=query.eq('archived',false);
        if('published' in resource)query=query.eq('published',resource.published);
        const {error,count}=await query;
        return error?null:count;
      }catch{return null}
    }));
    if(this.version===generation && this.stats())this.library.set(values);
  }
  protected readonly checkingRazorpay=signal(false);
  protected readonly razorpayStatus=signal('');
  private checkVersion=0;
  protected async checkRazorpay(){
    if(!this.client || !this.stats() || this.checkingRazorpay())return;
    const version=++this.checkVersion;
    this.checkingRazorpay.set(true);
    this.razorpayStatus.set('');
    const messages:Record<string,string>={
      connected:'Razorpay test API connected. No payment was made.',
      missing_keys:'Add both Razorpay test secrets in Supabase.',
      test_id_required:'Use a Test Mode Key ID starting with rzp_test_.',
      rejected:'Test credentials rejected. Check the matching test key pair.',
      restricted:'Razorpay denied access. Check key permissions and IP restrictions.',
      rate_limit:'Too many checks. Try again later.',
      unavailable:'Service unavailable. Try again later.',
      unexpected:'Unexpected Razorpay response. Connection not confirmed.'
    };
    const failure='Check the razorpay-test-check deployment and sign in again as admin.';
    try{
      const {data,error}=await this.client.functions.invoke('razorpay-test-check',{body:{}});
      if(version===this.checkVersion){
        const message=!error && typeof data?.code==='string' && Object.hasOwn(messages,data.code)
          ? messages[data.code] : failure;
        this.razorpayStatus.set(message);
      }
    }catch{
      if(version===this.checkVersion)this.razorpayStatus.set(failure);
    }finally{
      if(version===this.checkVersion)this.checkingRazorpay.set(false);
    }
  }
  private tab?: Storage;
  private readonly authKey='odisha-admin';
  private readonly pageKey='odisha-admin-page';
  protected readonly restoring=signal(false);
  private reset(){
    try { this.tab?.removeItem(this.pageKey); } catch { /* Storage unavailable. */ }
    this.checkVersion++;
    this.checkingRazorpay.set(false);
    this.razorpayStatus.set('');
    this.version++;this.library.set(this.resources.map(()=>null));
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
    try {
      const tab=window.sessionStorage;
      tab.setItem(this.authKey+'-probe','1');
      tab.removeItem(this.authKey+'-probe');
      this.tab=tab;
    } catch { /* Use memory only when the browser blocks tab storage. */ }
    this.client=createClient(url,key,{auth:{
      persistSession:!!this.tab,storage:this.tab,detectSessionInUrl:false,storageKey:this.authKey
    }});
    this.configured.set(true);
    const {data}=this.client.auth.onAuthStateChange((event)=>{
      if(event==='SIGNED_OUT')this.reset();
    });
    inject(DestroyRef).onDestroy(()=>{this.version++;data.subscription.unsubscribe()});
    if(this.tab){
      this.restoring.set(true);
      inject(PendingTasks).run(()=>this.restoreSession());
    }
  }
  private async restoreSession(){
    const generation=this.version;
    try{
      const result=await this.client!.auth.getSession();
      if(generation!==this.version)return;
      if(result.error)throw new Error();
      if(!result.data.session){this.reset();return}
      // A stored session is only a hint. access() checks permissions on the server.
      await this.access();
      if(this.stats()){
        const last=this.tab?.getItem(this.pageKey);
        this.page.set(this.entries.find(entry=>entry.label===last)?.label??'Overview');
      }
    }catch{
      this.reset();
      this.message.set('Could not restore your session. Sign in again.');
    }finally{this.restoring.set(false)}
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
      const generation=this.version;
      const {data,error}=await this.client.rpc('exam_admin_overview');
      if(generation!==this.version)return;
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
      if(result?.error)throw result.error;
    }catch{
      // Never reload a stale session after an offline sign-out.
      try { this.tab?.removeItem(this.authKey); } catch { /* Browser may block storage. */ }
      this.message.set('Sign-out could not be confirmed. Close this tab and check your connection.');
    }
  }
  protected requestLogout(){
    if(this.mayLeave())void this.logout();
  }
  protected async logout(){
    this.reset();
    this.busy.set(true);
    await this.endSession();
    this.busy.set(false);
  }
}
