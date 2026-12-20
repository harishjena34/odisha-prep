// Read-only diagnostic. Never expose provider responses, order details or keys.
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const reply = (code: string, status = 200) => Response.json({code}, {headers, status});
const env = (name: string) => Deno.env.get(name)?.trim() || '';
async function check(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, {headers});
  if (req.method !== 'POST') return reply('post_required', 405);
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer \S+$/i.test(auth)) return reply('sign_in', 401);
  try {
    const url = env('SUPABASE_URL');
    const pub = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}').default || env('SUPABASE_ANON_KEY');
    if (!url || !pub) return reply('server_config', 503);
    const session = {apikey: pub, Authorization: auth};
    const user = await fetch(url + '/auth/v1/user', {
      headers: session, signal: AbortSignal.timeout(8000), redirect: 'error',
    });
    if (!user.ok || !(await user.json())?.id) return reply('sign_in', 401);
    const admin = await fetch(url + '/rest/v1/rpc/exam_can_manage', {
      method: 'POST', headers: {...session, 'Content-Type':'application/json'}, body: '{}',
      signal: AbortSignal.timeout(8000), redirect: 'error',
    });
    if (!admin.ok || await admin.json() !== true) return reply('admin_only', 403);
    const id = env('RAZORPAY_TEST_KEY_ID');
    const secret = env('RAZORPAY_TEST_KEY_SECRET');
    if (!id || !secret) return reply('missing_keys');
    if (!/^rzp_test_[a-zA-Z0-9]+$/.test(id)) return reply('test_id_required');
    const result = await fetch('https://api.razorpay.com/v1/orders?count=1', {
      method: 'GET', headers: {Authorization:'Basic ' + btoa(id + ':' + secret)},
      signal: AbortSignal.timeout(10000), redirect: 'error',
    });
    if (!result.ok) {
      await result.body?.cancel();
      if (result.status === 401) return reply('rejected');
      if (result.status === 403) return reply('restricted');
      if (result.status === 429) return reply('rate_limit');
      return reply('unavailable');
    }
    const body = await result.json();
    return reply(body?.entity === 'collection' && Array.isArray(body.items) ? 'connected' : 'unexpected');
  } catch {
    return reply('unavailable');
  }
}
Deno.serve(check);
