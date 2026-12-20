import { dashboardSection, type Section } from './dashboard-nav';
import { PasswordField } from './password-field';
import { PasswordReset } from './password-reset';
import { Component, ElementRef, viewChild, DestroyRef, inject, signal } from '@angular/core';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { supabaseConfig } from './supabase.config';

@Component({
  selector: 'app-account',
  imports: [PasswordField, PasswordReset],
  templateUrl: './account.html',
  styleUrl: './account.css',
})
export class Account {
  private readonly destroyRef = inject(DestroyRef);
  client?: SupabaseClient;
  readonly panel = viewChild<ElementRef<HTMLDialogElement>>("panel");
  openSection(section:Section){
    if (!this.user()) return this.openLogin();
    window.location.hash = 'dashboard/' + section;
    window.scrollTo(0,0);
  }
  openLogin() { this.changeMode(false); this.panel()?.nativeElement.showModal(); }
  readonly user = signal<User | null>(null);
  readonly busy = signal(false);
  protected readonly mode = signal<'login' | 'register'>('login');
  readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly ready = signal(false);

  protected readonly resetting = signal(false);
  constructor() {
    const url = supabaseConfig.url.trim().replace(/\/$/, '');
    const key = supabaseConfig.publishableKey.trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !key.startsWith('sb_publishable_')) return;
    this.client = createClient(url, key);
    this.ready.set(true);
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      if(this.user()?.id !== session?.user.id) this.error.set('');
      this.user.set(session?.user ?? null);
      const dialog = this.panel()?.nativeElement;
      if (session && dialog?.open && !this.resetting()) {
        dialog.close();
        if (!dashboardSection(window.location.hash)) this.openSection('profile');
      }
    });
    this.destroyRef.onDestroy(() => data.subscription.unsubscribe());
  }

  protected changeMode(register: boolean) {
    this.mode.set(register ? 'register' : 'login');
    this.error.set('');
    this.notice.set('');
  }

  protected async submit(event: Event, form: HTMLFormElement) {
    event.preventDefault();
    if (!this.client || this.busy()) return;
    const values = new FormData(form);
    const email = String(values.get('email') ?? '').trim();
    const password = String(values.get('password') ?? '');
    const name = String(values.get('name') ?? '').trim();
    const register = this.mode() === 'register';
    this.error.set('');
    this.notice.set('');
    if (register && !name) {
      this.error.set('Enter your full name.');
      return;
    }
    this.busy.set(true);
    try {
      if (register) {
        const { data, error } = await this.client.auth.signUp({
          email, password,
          options: { data: { full_name: name }, emailRedirectTo: window.location.origin + '/' },
        });
        if (error) throw error;
        if (!data.session) {
          this.mode.set('login');
          this.notice.set('Check your inbox for a confirmation link. If already registered, sign in.');
        }
      } else {
        const { error } = await this.client.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      form.reset();
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Could not connect. Please try again.');
    } finally {
      this.busy.set(false);
    }
  }

  async logout() {
    if (!this.client || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { error } = await this.client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      this.changeMode(false);
      if (dashboardSection(window.location.hash)) window.location.hash='home';
    } catch {
      this.error.set('Sign out failed. Check your connection and try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
