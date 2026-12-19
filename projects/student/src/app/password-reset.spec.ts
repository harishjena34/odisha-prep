import { TestBed } from '@angular/core/testing';
import { it, expect, vi, beforeEach } from 'vitest';
import { PasswordReset } from './password-reset';

const auth=vi.hoisted(()=>({
  resetPasswordForEmail:vi.fn(),verifyOtp:vi.fn(),updateUser:vi.fn(),signOut:vi.fn()
}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({auth})}));
beforeEach(()=>{
  vi.resetAllMocks();
  auth.resetPasswordForEmail.mockResolvedValue({error:null});
  auth.verifyOtp.mockResolvedValue({data:{session:{}},error:null});
  auth.updateUser.mockResolvedValue({error:null});
  auth.signOut.mockResolvedValue({error:null});
});
async function request(){
  const f=TestBed.createComponent(PasswordReset);
  f.detectChanges();
  const root=f.nativeElement as HTMLElement;
  const submit=async(values:Record<string,string>)=>{
    const form=root.querySelector('form')!;
    for(const [key,value] of Object.entries(values))form.querySelector<HTMLInputElement>('[name='+key+']')!.value=value;
    await f.componentInstance.submit(new Event('submit'),form);
    f.detectChanges();
  };
  await submit({email:'test@example.org'});
  return {root,submit,f};
}
const fields={code:'12345678',password:'example-test-only',confirm:'example-test-only'};
it('updates only after recovery verification and closes the temporary session',async()=>{
  const {root,submit}=await request();
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('test@example.org');
  await submit(fields);
  expect(auth.verifyOtp).toHaveBeenCalledWith({type:'recovery',token:fields.code,email:'test@example.org'});
  expect(auth.updateUser).toHaveBeenCalledWith({password:fields.password});
  expect(auth.signOut).toHaveBeenCalledWith({scope:'local'});
  expect(root.textContent).toContain('Password updated');
});
it('rejects mismatched passwords before using the code',async()=>{
  const {submit}=await request();
  await submit({...fields,confirm:'different'});
  expect(auth.verifyOtp).not.toHaveBeenCalled();
});
it('does not change a password with an expired code',async()=>{
  auth.verifyOtp.mockResolvedValue({error:{},data:{session:null}});
  const {root,submit}=await request();
  await submit(fields);
  expect(auth.updateUser).not.toHaveBeenCalled();
  expect(root.textContent).toContain('expired');
});
it('handles rate limits',async()=>{
  auth.resetPasswordForEmail.mockResolvedValue({error:{status:429}});
  const {root}=await request();
  expect(root.textContent).toContain('Too many requests');
  expect(root.querySelector('[name=code]')).toBeNull();
});
it('clears recovery access if the password policy rejects an update',async()=>{
  auth.updateUser.mockResolvedValue({error:{}});
  const {root,submit}=await request();
  await submit(fields);
  expect(auth.signOut).toHaveBeenCalled();
  expect(root.textContent).toContain('fresh code');
});
it('reveals each reset field independently without verifying a code', async()=>{
  const {root,submit,f}=await request();
  const buttons=root.querySelectorAll<HTMLButtonElement>('password-field button');
  const types=()=>Array.from(root.querySelectorAll<HTMLInputElement>('password-field input'),i=>i.type);
  expect(types()).toEqual(['password','password']);
  buttons[0].click(); f.detectChanges();
  expect(types()).toEqual(['text','password']);
  buttons[1].click(); f.detectChanges();
  expect(types()).toEqual(['text','text']);
  expect(auth.verifyOtp).not.toHaveBeenCalled();
  await submit(fields);
  expect(auth.updateUser).toHaveBeenCalledWith({password:fields.password});
});
