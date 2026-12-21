import {expect,vi,it,afterEach} from 'vitest';
import {Catalogue} from './catalogue';
import {supabaseConfig} from './supabase.config';
afterEach(()=>vi.unstubAllGlobals());
it('requests published rows and recovers from a failed fetch',async()=>{
 supabaseConfig.url="https://sample.supabase.co";supabaseConfig.publishableKey="sb_publishable_sample";
 let offline=true;
 const fake=vi.fn(async(url:string)=>{
   if(offline)throw Error();
   return {ok:true,json:async()=>url.includes('exam_categories')?[{name:'Banking',description:'Bank exams'}]:[{name:'OTET',category:'Teaching'}]};
 });
 vi.stubGlobal('fetch',fake);
 const c=new Catalogue();
 await vi.waitFor(()=>expect(c.status()).toBe('failed'));
 offline=false;await c.load();
 expect(c.categories()[0].name).toBe('Banking');
 const request=fake.mock.calls.find(([url])=>url.includes('exam_catalogue'))![0];
 expect(request).toContain('published=eq.true');
 expect(request).toContain('mock_tests(id,created_at,');
 expect(request).toContain('mock_tests.published=eq.true');
 expect(c.exams()[0].name).toBe('OTET');
});
