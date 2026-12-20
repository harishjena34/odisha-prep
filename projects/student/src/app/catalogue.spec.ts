import {expect,vi,it,afterEach} from 'vitest';
import {Catalogue} from './catalogue';
import {supabaseConfig} from './supabase.config';
afterEach(()=>vi.unstubAllGlobals());
it('requests published rows and recovers from a failed fetch',async()=>{
 supabaseConfig.url="https://sample.supabase.co";supabaseConfig.publishableKey="sb_publishable_sample";
 const fake=vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ok:true,json:async()=>[{name:'OTET',category:'Teaching'}]});
 vi.stubGlobal('fetch',fake);
 const c=new Catalogue();
 await vi.waitFor(()=>expect(c.status()).toBe('failed'));
 await c.load();
 expect(fake.mock.calls[0][0]).toContain('published=eq.true');
 expect(fake.mock.calls[0][0]).toContain('mock_tests(id,created_at,');
 expect(fake.mock.calls[0][0]).toContain('mock_tests.published=eq.true');
 expect(c.exams()[0].name).toBe('OTET');
});
