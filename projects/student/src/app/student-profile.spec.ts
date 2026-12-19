import { TestBed } from '@angular/core/testing';
import { it, expect, vi } from 'vitest';
import { StudentProfile, indianNumber } from './student-profile';
it('accepts India numbers with or without calling code', () => {
  expect(indianNumber('90000 00000')).toBe('+919000000000');
  expect(indianNumber('+91-9000000000')).toBe('+919000000000');
});
it('rejects missing and malformed mobile numbers', () => {
  for (const value of ['', '+91', '1234567890', '78888888', 'abc']) expect(indianNumber(value)).toBe('');
});
it('starts without consent and uses the current user ID when saving', async () => {
  const f = TestBed.createComponent(StudentProfile);
  const single = vi.fn().mockResolvedValue({data:{full_name:'Test',mobile:'+919000000000',account_status:'active'},error:null});
  const insert = vi.fn(() => ({select:()=>({single})}));
  const table = {select:()=>({eq:()=>({maybeSingle:async()=>({data:null,error:null})})}),insert};
  f.componentRef.setInput('client',{from:()=>table});
  f.componentRef.setInput('student',{id:'abc',user_metadata:{full_name:'Test'}});
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  expect(el.querySelector<HTMLInputElement>('[name=updates]')!.checked).toBe(false);
  const phone = el.querySelector<HTMLInputElement>('[name=mobile]')!;
  expect(phone.required).toBe(true);
  phone.value='9000000000';
  phone.dispatchEvent(new Event('input'));
  el.querySelector('form')!.dispatchEvent(new Event('submit',{cancelable:true}));
  await f.whenStable();
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({id:'abc',mobile:'+919000000000',whatsapp_opt_in:false}));
});
