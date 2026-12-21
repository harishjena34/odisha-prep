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

describe('Razorpay checkout',()=>{
 async function render(tester:boolean,state='paid'){
  const fixture=TestBed.createComponent(Plans);
  const item={id:'p',title:'OTET',rupees:10,months:0,tests:['t'],visible:true};
  let paid=false;
  const calls:unknown[]=[];
  fixture.componentRef.setInput('db',{
   rpc:async(name:string)=>({data:name==='exam_can_manage'?tester:
    {plans:[item],tests:[],requests:paid?[{...item,plan:'p',state:'active'}]:[]}}),
   functions:{invoke:async(name:string,args:{body:unknown})=>{
     calls.push([name,args.body]);paid=state==='paid'||state==='missing';return {data:{state}};
   }}
  });
  fixture.detectChanges();await fixture.whenStable();fixture.detectChanges();
  return {fixture,calls,item};
 }
 it('offers only Razorpay checkout and status checks to testers',async()=>{
  const {fixture}=await render(true);
  const buttons=Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('article button'));
  expect(buttons.map(b=>b.textContent.trim())).toEqual(['Razorpay test · ₹10','Check Razorpay']);
 });
 it('keeps manual requests for regular students and blocks test checkout',async()=>{
  const {fixture,calls,item}=await render(false);
  expect(fixture.nativeElement.textContent).toContain('Request access');
  await fixture.componentInstance.razorpay(item,'start');
  expect(calls).toEqual([]);
 });
 it('refreshes access after a verified payment without opening another checkout',async()=>{
  const {fixture,calls,item}=await render(true);
  await fixture.componentInstance.razorpay(item,'check');
  fixture.detectChanges();
  expect(calls).toEqual([['razorpay-test',{plan:'p',action:'check'}]]);
  expect(fixture.nativeElement.textContent).toContain('Series · active');
 });
 it('refreshes access when the webhook settled the open order first',async()=>{
  const {fixture,calls,item}=await render(true,'missing');
  await fixture.componentInstance.razorpay(item,'check');
  fixture.detectChanges();
  expect(calls.length).toBe(1);
  expect(fixture.nativeElement.textContent).toContain('Series · active');
  expect(fixture.nativeElement.textContent).not.toContain('No open Razorpay');
 });
 it('offers a status check without another checkout while pending',async()=>{
  const {fixture,item}=await render(true,'pending');
  await fixture.componentInstance.razorpay(item,'check');
  fixture.detectChanges();
  const card=fixture.nativeElement.querySelector('article');
  expect(card.querySelectorAll('button').length).toBe(1);
  expect(card.textContent).toContain('Check Razorpay');
  expect(card.textContent).toContain('Payment pending');
 });
 it('offers a retry after failure without granting access',async()=>{
  const {fixture,item}=await render(true,'failed');
  await fixture.componentInstance.razorpay(item,'check');
  fixture.detectChanges();
  expect(fixture.nativeElement.textContent).toContain('Retry Razorpay test');
  expect(fixture.nativeElement.textContent).not.toContain('Series · active');
 });
});

it('lets a student open retained tests without showing admin controls',async()=>{
 const f=TestBed.createComponent(Plans);
 const paper={id:'old',title:'Previously purchased mock',duration_minutes:15,question_count:5,correct_points:1,penalty:0};
 f.componentRef.setInput('db',{rpc:async(name:string)=>({data:name==='exam_can_manage'?false:{plans:[],tests:[],requests:[],retained:[paper]}})});
 let opened='';
 f.componentInstance.openTest.subscribe(t=>opened=t.id);
 f.detectChanges();await f.whenStable();f.detectChanges();
 const root=f.nativeElement as HTMLElement;
 expect(root.textContent).toContain(paper.title);
 expect(root.textContent).not.toContain('Delete');
 Array.from(root.querySelectorAll('button')).find(b=>b.textContent.trim()==='Open test')!.click();
 expect(opened).toBe(paper.id);
});
