import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Account } from './account';
import { supabaseConfig } from './supabase.config';

const auth = vi.hoisted(() => ({
  signUp: vi.fn(), signInWithPassword: vi.fn(), signOut: vi.fn(),
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
}));
vi.mock('@supabase/supabase-js', () => ({createClient: () => ({auth})}));
describe('Student account', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseConfig.url = 'https://test.supabase.co';
    supabaseConfig.publishableKey = 'sb_publishable_example';
  });
  function mount() {
    const f = TestBed.createComponent(Account);
    f.detectChanges();
    const root = f.nativeElement as HTMLElement;
    const form = root.querySelector('form')!;
    return { f, root, form };
  }
  it('blocks submission without configuration', () => {
    supabaseConfig.url = '';
    expect(mount().form.querySelector('button')?.disabled).toBe(true);
  });
  it('registers with a name and shows confirmation', async () => {
    auth.signUp.mockResolvedValue({data:{session:null},error:null});
    const {f,form} = mount();
    form.querySelector<HTMLButtonElement>('.link')!.click();
    f.detectChanges();
    form.querySelector<HTMLInputElement>('[name=name]')!.value = 'Test Student';
    form.querySelector<HTMLInputElement>('[name=email]')!.value = 'test@example.org';
    form.querySelector<HTMLInputElement>('[name=password]')!.value = 'demo-password';
    form.dispatchEvent(new Event('submit',{cancelable:true}));
    await f.whenStable();
    f.detectChanges();
    expect(auth.signUp).toHaveBeenCalledWith(expect.objectContaining({email:'test@example.org'}));
    expect(form.textContent).toContain('Check your inbox');
  });
  it('reports login failure without showing the dashboard', async () => {
    auth.signInWithPassword.mockResolvedValue({error:new Error('Invalid credentials')});
    const {f,form,root} = mount();
    form.dispatchEvent(new Event('submit',{cancelable:true}));
    await f.whenStable();
    f.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Invalid credentials');
    expect(form.hidden).toBe(false);
  });
  it('toggles without submitting and hides the password on switching to registration', () => {
    const {f,form} = mount();
    const field = form.querySelector<HTMLInputElement>('[name=password]')!;
    const toggle = form.querySelector<HTMLButtonElement>('password-field button')!;
    field.value = 'demo-password';
    expect(field.type).toBe('password');
    toggle.click(); f.detectChanges();
    expect(field.type).toBe('text');
    expect(new FormData(form).get('password')).toBe('demo-password');
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    toggle.click(); f.detectChanges();
    expect(field.type).toBe('password');
    toggle.click(); f.detectChanges();
    form.querySelector<HTMLButtonElement>('.link')!.click(); f.detectChanges();
    expect(field.type).toBe('password');
    expect(field.autocomplete).toBe('new-password');
    expect(field.value).toBe('');
    toggle.click(); f.detectChanges();
    expect(field.type).toBe('text');
  });
});
