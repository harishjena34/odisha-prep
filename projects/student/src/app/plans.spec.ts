import {TestBed} from '@angular/core/testing';
import {Plans} from './plans';

describe('Access requests',()=>{
 async function render(admin:boolean){
  const fixture=TestBed.createComponent(Plans);
  const plan={id:'plan',title:'Teaching',rupees:99,months:1,tests:[],visible:true};
  const data={plans:[plan],requests:[{...plan,id:'req',plan:'plan',state:'pending',student:'uid',name:'Test'}],tests:[]};
  fixture.componentRef.setInput('db',{rpc:async()=>({data})});
  fixture.componentRef.setInput('admin',admin);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
 }
 it('does not offer a duplicate pass while waiting',async()=>{
  const root=(await render(false)).nativeElement as HTMLElement;
  expect(root.textContent).toContain('Pass · pending');
  expect(root.querySelector('article button')).toBeNull();
  expect(root.textContent).not.toContain('Activate');
 });
 it('requires fresh verification after refresh',async()=>{
  const f=await render(true);
  const root=f.nativeElement as HTMLElement;
  const activate=Array.from(root.querySelectorAll('button')).find(b=>b.textContent.trim()==='Activate')!;
  expect(activate.disabled).toBe(true);
  root.querySelector<HTMLInputElement>('article input')!.click();
  f.detectChanges();
  expect(activate.disabled).toBe(false);
  await f.componentInstance.act();
  f.detectChanges();
  expect(activate.disabled).toBe(true);
 });
});
