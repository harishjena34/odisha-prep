import { Catalogue } from './catalogue';
import { Component, inject, OnInit, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { SupabaseClient, User } from '@supabase/supabase-js';

interface Profile {
  full_name: string;
  mobile: string;
  district: string | null;
  preferred_language: string | null;
  target_exam: string | null;
  whatsapp_opt_in: boolean;
  account_status: 'active' | 'suspended';
}
export function indianNumber(value: string) {
  const clean = value.replace(/[\s-]/g, '').replace(/^\+91/, '');
  return /^[6-9]\d{9}$/.test(clean) ? '+91' + clean : '';
}
@Component({
  selector: 'student-profile',
  imports: [FormsModule],
  templateUrl: './student-profile.html',
  styleUrl: './student-profile.css',
})
export class StudentProfile implements OnInit {
  readonly client = input.required<SupabaseClient>();
  readonly student = input.required<User>();
  readonly explore = output<void>();
  protected readonly state = signal<'loading'|'failed'|'edit'|'view'>('loading');
  protected readonly saved = signal<Profile|null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  private readonly catalogue=inject(Catalogue);
  protected get exams() {
    const names = this.catalogue.exams().map(item=>item.name);
    const previous = this.saved()?.target_exam;
    if(previous) names.push(previous);
    return [...new Set([...names,'Other'])];
  }
  protected name = '';
  protected phone = '';
  protected district = '';
  protected exam = '';
  protected language = '';
  protected whatsapp = false;
  protected get changed() {
    return !!this.saved() && indianNumber(this.phone) !== this.saved()?.mobile;
  }
  ngOnInit() { void this.load(); }
  protected async load() {
    this.state.set('loading');
    this.error.set('');
    try {
      const {data,error} = await this.client().from('student_profiles').select('*')
        .eq('id',this.student().id).maybeSingle();
      if (error) throw error;
      this.saved.set(data);
      if (data) this.state.set('view');
      else this.edit();
    } catch {
      this.state.set('failed');
    }
  }
  protected edit() {
    const p = this.saved();
    this.name = p?.full_name ?? String(this.student().user_metadata['full_name'] ?? '');
    this.phone = p?.mobile.slice(3) ?? '';
    this.district = p?.district ?? '';
    this.exam = p?.target_exam ?? '';
    this.language = p?.preferred_language ?? '';
    this.whatsapp = p?.whatsapp_opt_in ?? false;
    this.error.set('');
    this.state.set('edit');
  }
  protected async save() {
    if (this.busy()) return;
    const mobile = indianNumber(this.phone);
    if (!mobile || !this.name.trim()) {
      this.error.set('Enter your name and a valid 10-digit Indian mobile number.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    const id = this.student().id;
    const fields = { full_name:this.name.trim(), mobile, district:this.district.trim() || null,
      preferred_language:this.language || null, target_exam:this.exam || null,
      whatsapp_opt_in: !this.changed && this.whatsapp };
    try {
      const table = this.client().from('student_profiles');
      const request = this.saved() ? table.update(fields).eq('id',id) : table.insert({id,...fields});
      const { data,error } = await request.select('*').single();
      if (error || !data) throw error;
      this.saved.set(data);
      this.state.set('view');
    } catch {
      this.error.set('Could not save your profile. Check your connection and try again, or refresh the page.');
    } finally {
      this.busy.set(false);
    }
  }
}
