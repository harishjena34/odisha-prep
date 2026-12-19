import {PaymentHistory} from '../../../student/src/app/payment-history';
import { Plans } from '../../../student/src/app/plans';
import { StudentManager } from './student-manager';
import { ExamManager } from './exam-manager';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseConfig } from '../../../student/src/app/supabase.config';

interface Summary {
  profiles:number; active:number; suspended:number; opted_in:number;
  exams:{exam:string;total:number}[];
}
@Component({imports:[ExamManager,StudentManager,Plans,PaymentHistory],selector:'app-root',templateUrl:'./app.html',styleUrl:'./app.css'})
export class App {
  protected showPayments=signal(false);
  protected showPlans=signal(false);
  protected client?:SupabaseClient;
  protected readonly showStudents=signal(false);
  protected readonly stats=signal<Summary|null>(null);
  protected readonly busy=signal(false);
  protected readonly message=signal('');
  protected readonly configured=signal(false);
  protected readonly refreshed=signal('');
  constructor(){
    const url=supabaseConfig.url.trim().replace(/\/$/,'');
    const key=supabaseConfig.publishableKey.trim();
    if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||!key.startsWith('sb_publishable_'))return;
    this.client=createClient(url,key,{auth:{persistSession:false,detectSessionInUrl:false,storageKey:'odisha-admin'}});
    this.configured.set(true);
    const {data}=this.client.auth.onAuthStateChange((event)=>{
      if(event==='SIGNED_OUT')this.stats.set(null);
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
      this.refreshed.set(new Date().toLocaleTimeString());
    }catch(error){
      this.stats.set(null);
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
    this.stats.set(null);
    this.busy.set(true);
    await this.endSession();
    this.busy.set(false);
  }
}
