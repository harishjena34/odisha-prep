// Run in a fresh Pages checkout before either Angular production build.
// This config ships to browsers. Only public Supabase settings belong here.
import { writeFileSync } from 'node:fs';

const url = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
const publishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY || '').trim();

if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
  throw new Error('Set SUPABASE_URL to the HTTPS project URL in Cloudflare Pages.');
}
if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
  throw new Error('Set SUPABASE_PUBLISHABLE_KEY to the public sb_publishable_ key.');
}

const target = new URL('../projects/student/src/app/supabase.config.ts', import.meta.url);
writeFileSync(target, 'export const supabaseConfig = ' + JSON.stringify({ url, publishableKey }) + ';\n',
  { encoding: 'utf8', flag: 'wx' });
