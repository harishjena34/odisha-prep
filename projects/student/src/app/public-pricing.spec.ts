import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PublicPricing } from './public-pricing';
import { supabaseConfig } from './supabase.config';

const original = {...supabaseConfig};
const request = vi.fn();
beforeEach(() => {
  Object.assign(supabaseConfig, {url:'https://example.supabase.co', publishableKey:'sb_publishable_dummy'});
  vi.stubGlobal('fetch',request.mockReset());
});
afterEach(() => {
  vi.unstubAllGlobals();
  Object.assign(supabaseConfig,original);
});
async function render(){
  const f=TestBed.createComponent(PublicPricing);
  await vi.waitFor(()=>expect(f.componentInstance.status()).not.toBe('loading'));
  f.detectChanges();
  return {f,root:f.nativeElement as HTMLElement};
}
it('shows public prices and opens sign-in without requesting access',async()=>{
  request.mockResolvedValue({ok:true,json:async()=>[
    {title:'Teaching',rupees:99,months:0,tests:['OTET Paper 1']},
    {title:'Pass',rupees:199,months:3,tests:[]}
  ]});
  const {f,root}=await render();
  expect(root.textContent).toContain('₹99');
  expect(root.textContent).toContain('OTET Paper 1');
  expect(root.textContent).toContain('3 months');
  expect(root.textContent).toContain('₹199');
  const login=vi.fn();
  f.componentInstance.login.subscribe(login);
  root.querySelector<HTMLButtonElement>('article button')!.click();
  expect(login).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledWith('https://example.supabase.co/rest/v1/rpc/public_pricing',
    expect.objectContaining({credentials:'omit',body:'{}'}));
});
it('shows no invented prices for an empty catalogue',async()=>{
  request.mockResolvedValue({ok:true,json:async()=>[]});
  const {root}=await render();
  expect(root.textContent).toContain('No plans available');
  expect(root.querySelector('article')).toBeNull();
});
it('allows retry and login when the pricing service is unavailable',async()=>{
  request.mockResolvedValue({ok:false});
  const {root}=await render();
  expect(root.querySelector('[role=alert]')).toBeTruthy();
  expect(root.textContent).toContain('Try again');
  expect(root.textContent).toContain('Student login');
});
