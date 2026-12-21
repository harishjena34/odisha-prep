import { TestBed } from '@angular/core/testing';
import { expect,it,vi,beforeEach } from 'vitest';
import { App } from './app';
import { supabaseConfig } from '../../../student/src/app/supabase.config';

const api=vi.hoisted(()=>({
  rpc:vi.fn(), from:vi.fn(), functions:{invoke:vi.fn()},
  auth:{getSession:vi.fn(),signInWithPassword:vi.fn(),signOut:vi.fn(),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}
}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>api}));
beforeEach(()=>{
  vi.clearAllMocks();
  sessionStorage.clear();
  api.auth.getSession.mockResolvedValue({data:{session:null},error:null});
  supabaseConfig.url='https://test.supabase.co';
  supabaseConfig.publishableKey='sb_publishable_example';
  api.auth.signInWithPassword.mockResolvedValue({error:null});
  api.auth.signOut.mockResolvedValue({error:null});
});
async function submit(){
  const f=TestBed.createComponent(App);
  f.detectChanges();await f.whenStable();f.detectChanges();
  const el=f.nativeElement as HTMLElement;
  el.querySelector('form')!.dispatchEvent(new Event('submit',{cancelable:true}));
  await f.whenStable();f.detectChanges();
  return {el,f};
}
it('denies normal users even with valid login',async()=>{
  api.rpc.mockResolvedValue({error:{code:'42501'}});
  const {el}=await submit();
  expect(el.textContent).toContain('Admin access required');
  expect(api.auth.signOut).toHaveBeenCalledWith({scope:'local'});
  expect(el.querySelector('.metrics')).toBeNull();
});
it('shows counts and clears them on loss of permission',async()=>{
  api.rpc.mockResolvedValueOnce({data:{profiles:2,active:2,suspended:0,opted_in:1,exams:[{exam:'OTET',total:2}]}});
  const {el,f}=await submit();
  expect(el.textContent).toContain('OTET');
  api.rpc.mockResolvedValueOnce({error:{code:'42501'}});
  el.querySelector<HTMLButtonElement>('.heading button')!.click();
  await f.whenStable();f.detectChanges();
  expect(el.querySelector('.metrics')).toBeNull();
});
it('does not query data on invalid login',async()=>{
  api.auth.signInWithPassword.mockResolvedValueOnce({error:{}});
  await submit();
  expect(api.rpc).not.toHaveBeenCalled();
});
it('shows and hides the admin password without signing in',async()=>{
  const f=TestBed.createComponent(App);
  f.detectChanges();await f.whenStable();f.detectChanges();
  const root=f.nativeElement as HTMLElement;
  const input=root.querySelector<HTMLInputElement>('[name=password]')!;
  const button=root.querySelector<HTMLButtonElement>('password-field button')!;
  expect(input.type).toBe('password');
  button.click(); f.detectChanges();
  expect(input.type).toBe('text');
  expect(api.auth.signInWithPassword).not.toHaveBeenCalled();
  input.form!.reset(); f.detectChanges();
  expect(input.type).toBe('password');
});

it('counts active questions and separates published mocks from drafts',async()=>{
  api.rpc.mockResolvedValueOnce({data:{profiles:0,active:0,suspended:0,opted_in:0,exams:[]}});
  const eq=vi.fn((field:string,value:boolean)=>({count:field==='archived'?8:value?3:0}));
  api.from.mockReturnValue({select:()=>({count:1,eq})});
  const {el,f}=await submit();
  await vi.waitFor(()=>{
    f.detectChanges();
    expect(Array.from(el.querySelectorAll('.resource b'),b=>b.textContent)).toEqual(['1','8','3','0']);
  });
  expect(eq.mock.calls).toEqual([['archived',false],['published',true],['published',false]]);
});

it('checks Razorpay only on request and never displays raw provider data',async()=>{
  api.rpc.mockResolvedValueOnce({data:{profiles:0,active:0,suspended:0,opted_in:0,exams:[]}});
  const {el,f}=await submit();
  expect(api.functions.invoke).not.toHaveBeenCalled();
  const button=el.querySelector<HTMLButtonElement>('[data-rzp-check]')!;
  api.functions.invoke.mockResolvedValueOnce({data:{code:'connected',detail:'private detail'}});
  button.click();button.click();await f.whenStable();f.detectChanges();
  expect(api.functions.invoke).toHaveBeenCalledTimes(1);
  expect(api.functions.invoke).toHaveBeenCalledWith('razorpay-test-check',{body:{}});
  expect(el.textContent).toContain('Razorpay test API connected');
  expect(el.textContent).not.toContain('private detail');
  api.functions.invoke.mockResolvedValueOnce({error:{message:'private detail'}});
  button.click();await f.whenStable();f.detectChanges();
  expect(el.textContent).not.toContain('private detail');
  expect(el.textContent).not.toContain('API connected');
  expect(el.textContent).toContain('deployment');
});

it('restores a saved tab only after the admin check and clears navigation on sign-out',async()=>{
  sessionStorage.setItem('odisha-admin-page','Transactions');
  api.auth.getSession.mockResolvedValueOnce({data:{session:{}}});
  api.rpc.mockResolvedValueOnce({data:{profiles:1,active:1,suspended:0,opted_in:0,exams:[]}});
  const f=TestBed.createComponent(App);
  f.detectChanges();
  expect(f.nativeElement.querySelector('form')).toBeNull();
  expect(f.nativeElement.querySelector('nav')).toBeNull();
  await f.whenStable();f.detectChanges();
  expect(api.rpc).toHaveBeenCalledWith('exam_admin_overview');
  expect(f.nativeElement.querySelector('h1').textContent).toBe('Transactions');
  expect(api.auth.signInWithPassword).not.toHaveBeenCalled();
  f.nativeElement.querySelector('.foot button').click();
  await f.whenStable();f.detectChanges();
  expect(sessionStorage.getItem('odisha-admin-page')).toBeNull();
  expect(f.nativeElement.textContent).toContain('Admin sign in');
});
it('rejects a saved session if admin permission was revoked',async()=>{
  api.auth.getSession.mockResolvedValueOnce({data:{session:{}}});
  api.rpc.mockResolvedValueOnce({error:{code:'42501'}});
  const f=TestBed.createComponent(App);
  f.detectChanges();await f.whenStable();f.detectChanges();
  expect(f.nativeElement.querySelector('nav')).toBeNull();
  expect(f.nativeElement.textContent).toContain('Admin access required');
  expect(api.auth.signOut).toHaveBeenCalledWith({scope:'local'});
});
it('does not request admin data without a session',async()=>{
  const f=TestBed.createComponent(App);
  f.detectChanges();await f.whenStable();f.detectChanges();
  expect(api.rpc).not.toHaveBeenCalled();
  expect(f.nativeElement.textContent).toContain('Admin sign in');
});
