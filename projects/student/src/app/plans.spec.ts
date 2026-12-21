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

describe('Test payment recovery',()=>{
 async function render(last:string){
  const fixture=TestBed.createComponent(Plans);
  const item={id:'p',title:'Recovery trial',rupees:99,months:0,tests:['t'],visible:true};
  let paid=false;
  const calls:string[]=[];
  fixture.componentRef.setInput('db',{
   rpc:async(name:string)=>({data:name==='exam_can_manage'?true:name==='cf_open_test_orders'?
    (paid?[]:[{plan:'p',title:item.title,last,amount:99}]):
    {plans:[item],tests:[],requests:paid?[{...item,plan:'p',state:'active'}]:[]}}),
   functions:{invoke:async(_:string,args:{body:{action:string}})=>{
     calls.push(args.body.action);paid=true;return {data:{state:'missing'}};
   }}
  });
  fixture.detectChanges();await fixture.whenStable();fixture.detectChanges();
  return {fixture,calls,item};
 }
 it('offers retry for failed checkout',async()=>{
  const {fixture}=await render('FAILED');
  expect(fixture.nativeElement.textContent).toContain('Retry checkout');
 });
 it('rechecks a pending payment and handles an earlier webhook',async()=>{
  const {fixture,calls,item}=await render('PENDING');
  expect(fixture.nativeElement.textContent).not.toContain('Retry checkout');
  await fixture.componentInstance.pay(item,'start');
  fixture.detectChanges();
  expect(calls).toEqual(['check']);
  expect(fixture.nativeElement.textContent).toContain('Access active');
  expect(fixture.nativeElement.textContent).not.toContain('Unfinished orders');
 });
 it('limits Razorpay to testers and handles a missing order without starting checkout',async()=>{
  const {fixture,calls,item}=await render('FAILED');
  const component=fixture.componentInstance;
  component.sandbox.set(false);
  await component.razorpay(item,'start');
  expect(calls).toEqual([]);
  component.sandbox.set(true);
  await component.razorpay(item,'check');
  expect(calls).toEqual(['check']);
  expect(component.note()).toContain('No open Razorpay');
 });
});
