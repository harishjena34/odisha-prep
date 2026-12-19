import { PasswordField } from './password-field';
import { Component, inject, DestroyRef, output, signal } from '@angular/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseConfig } from './supabase.config';

@Component({
  selector: 'password-reset',
  imports: [PasswordField],
  templateUrl: './password-reset.html',
  styleUrl: './password-reset.css',
})
export class PasswordReset {
  readonly back = output<void>();
  readonly stage = signal<'email'|'code'|'done'>('email');
  readonly busy = signal(false);
  readonly error = signal('');
  email = '';
  private readonly destroy = inject(DestroyRef);
  private client?: SupabaseClient;

  // Keep recovery credentials out of both the student and admin sessions.
  private recovery() {
    return this.client ??= createClient(supabaseConfig.url.trim(), supabaseConfig.publishableKey.trim(), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
        storageKey: 'utkalmock-recovery-' + crypto.randomUUID() }
    });
  }

  async submit(event: Event, form: HTMLFormElement) {
    event.preventDefault();
    if (this.busy() || this.stage() === 'done') return;
    this.error.set('');
    const values = new FormData(form);
    this.busy.set(true);
    try {
      if (this.stage() === 'email') {
        this.email = String(values.get('email') ?? '').trim();
        if (!this.email) { this.error.set('Enter your email address.'); return; }
        const {error} = await this.recovery().auth.resetPasswordForEmail(this.email);
        if (error?.status === 429) {
          this.error.set('Too many requests. Wait a few minutes before trying again.');
          return;
        }
        if (error && (!error.status || error.status >= 500)) throw error;
        this.stage.set('code');
        return;
      }
      const token = String(values.get('code') ?? '').trim();
      const password = String(values.get('password') ?? '');
      if (!/^\d{6,10}$/.test(token)) { this.error.set('Enter the numeric code from your email.'); return; }
      if (password.length < 8) { this.error.set('Use at least 8 characters.'); return; }
      if (password !== values.get('confirm')) { this.error.set('Passwords do not match.'); return; }
      const auth = this.recovery().auth;
      try {
        const {data,error} = await auth.verifyOtp({email:this.email, token, type:'recovery'});
        if (this.destroy.destroyed) return;
        if (error || !data.session) {
          this.error.set('Code invalid or expired. Check the latest email or request another code.');
          return;
        }
        const result = await auth.updateUser({password});
        form.reset();
        if (result.error) {
          this.error.set('Could not update password. Request a fresh code and use a stronger, different password.');
          return;
        }
        this.stage.set('done');
      } finally {
        this.client = undefined;
        await auth.signOut({scope:'local'}).catch(() => undefined);
      }
    } catch {
      this.error.set('Unable to connect. Check your connection and request a new code.');
    } finally {
      this.busy.set(false);
    }
  }
}
