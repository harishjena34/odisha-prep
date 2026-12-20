import { AvailabilityNotice } from './availability';
import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { supabaseConfig } from './supabase.config';

interface Offer {
  title: string;
  rupees: number;
  months: number;
  tests: string[];
}

@Component({
  selector: 'public-pricing',
  imports: [AvailabilityNotice],
  templateUrl: './public-pricing.html',
  styleUrl: './public-pricing.css',
})
export class PublicPricing {
  readonly login = output<void>();
  readonly offers = signal<Offer[]>([]);
  readonly status = signal<'loading'|'ready'|'failed'>('loading');
  private readonly destroy = inject(DestroyRef);

  constructor() { void this.load(); }

  async load() {
    this.status.set('loading');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const unregister = this.destroy.onDestroy(() => controller.abort());
    try {
      const url = supabaseConfig.url.trim().replace(/\/$/, '');
      const apikey = supabaseConfig.publishableKey.trim();
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !apikey.startsWith('sb_publishable_')) throw Error();
      const response = await fetch(url + '/rest/v1/rpc/public_pricing', {
        method: 'POST', headers: { apikey, 'Content-Type': 'application/json' },
        body: '{}', credentials: 'omit', cache: 'no-store', signal: controller.signal
      });
      if (!response.ok) throw Error();
      const data: Offer[] = await response.json();
      if (!Array.isArray(data) || !data.every(p => typeof p?.title === 'string' &&
        Number.isInteger(p.rupees) && p.rupees > 0 && [0,1,3,12].includes(p.months) &&
        Array.isArray(p.tests) && p.tests.every(t => typeof t === 'string'))) throw Error();
      this.offers.set(data);
      this.status.set('ready');
    } catch {
      this.status.set('failed');
    } finally {
      clearTimeout(timer);
      if (!this.destroy.destroyed) unregister();
    }
  }
}
