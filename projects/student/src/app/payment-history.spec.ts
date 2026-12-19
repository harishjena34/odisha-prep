import {TestBed} from '@angular/core/testing';
import {PaymentHistory} from './payment-history';

describe('Payment reporting',()=>{
 async function report(admin:boolean){
  const fixture=TestBed.createComponent(PaymentHistory);
  const order={id:'local',ref:'test_test',name:'Demo Student',title:'Cashfree Sandbox Trial',months:0,
    amount:99,state:'paid',created:'2026-01-01T19:00:00Z',attempts:[],failures:0};
  const data={items:[order],total:1,paid:1,failed:0,gross:99,unchecked:1,open:0,closed:0};
  fixture.componentRef.setInput('admin',admin);
  fixture.componentRef.setInput('db',{rpc:async()=>({data}),functions:{invoke:async()=>({data:{state:'synced',count:0}})}});
  fixture.detectChanges();await fixture.whenStable();fixture.detectChanges();
  return fixture;
 }
 it('shows a test sale in IST without admin controls',async()=>{
  const f=await report(false);
  const html=f.nativeElement.textContent;
  expect(html).toContain('₹99');expect(html).toContain('02 Jan 2026');
  expect(html).not.toContain('Demo Student');expect(html).not.toContain('Sync attempts');
  expect(html).toContain('No money collected');
 });
 it('allows the administrator to refresh attempts',async()=>{
  const f=await report(true);
  expect(f.nativeElement.textContent).toContain('Demo Student');
  f.nativeElement.querySelector('details button').click();
  await f.whenStable();f.detectChanges();
  expect(f.nativeElement.textContent).toContain('0 found');
 });
 it('rejects a reversed date range',async()=>{
  const f=await report(false);
  const c=f.componentInstance;
  c.from='2026-01-02';c.to='2026-01-01';await c.load();
  expect(c.note()).toContain('end date');
 });
});
