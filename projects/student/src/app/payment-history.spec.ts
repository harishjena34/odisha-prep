import {TestBed} from '@angular/core/testing';
import {PaymentHistory} from './payment-history';

describe('Payment reporting',()=>{
 async function report(admin:boolean){
  const fixture=TestBed.createComponent(PaymentHistory);
  const order={id:'order_ABC',payment:'pay_XYZ',name:'Demo Student',title:'OTET',months:0,
    amount:99,state:'paid',created:'2026-01-01T19:00:00Z'};
  const data={items:[order],total:1,paid:1,gross:99,open:0};
  fixture.componentRef.setInput('admin',admin);
  fixture.componentRef.setInput('db',{rpc:async(name:string,args:{p_admin:boolean})=>
   ({data:name==='rzp_test_history' && args.p_admin===admin?data:null})});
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
 it('shows the buyer and Razorpay references for admin review',async()=>{
  const f=await report(true);
  const text=f.nativeElement.textContent;
  expect(text).toContain('Demo Student');
  expect(text).toContain('order_ABC');
  expect(text).toContain('pay_XYZ');
 });
 it('rejects a reversed date range',async()=>{
  const f=await report(false);
  const c=f.componentInstance;
  c.from='2026-01-02';c.to='2026-01-01';await c.load();
  expect(c.note()).toContain('end date');
 });
});
