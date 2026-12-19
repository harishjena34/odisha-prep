import { PasswordField } from './password-field';
import { PasswordReset } from './password-reset';
import {PerformancePanel} from './performance-panel';
import { AttemptHistory } from './attempt-history';
import { StudentProfile } from './student-profile';
import { Component, ElementRef, viewChild, DestroyRef, inject, signal } from '@angular/core';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { supabaseConfig } from './supabase.config';

@Component({
  selector: 'app-account',
  imports: [PasswordField, PasswordReset, StudentProfile, AttemptHistory, PerformancePanel],
  templateUrl: './account.html',
  styleUrl: './account.css',
})
export class Account {
  private readonly destroyRef = inject(DestroyRef);
  client?: SupabaseClient;
  protected readonly section = signal<'profile'|'history'|'stats'>('profile');
  readonly panel = viewChild.required<ElementRef<HTMLDialogElement>>("panel");
  openSection(section:'profile'|'history'|'stats'){
    this.section.set(section);
    this.openLogin();
    this.panel().nativeElement.scrollTop=0;
  }
  openLogin() { this.changeMode(false); this.panel().nativeElement.showModal(); }
  readonly user = signal<User | null>(null);
  protected readonly busy = signal(false);
  protected readonly mode = signal<'login' | 'register'>('login');
  protected readonly error = signal('');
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
      if(this.user()?.id !== session?.user.id) this.section.set('profile');
      this.user.set(session?.user ?? null);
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

  protected async logout() {
    if (!this.client || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { error } = await this.client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      this.changeMode(false);
    } catch {
      this.error.set('Sign out failed. Check your connection and try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
