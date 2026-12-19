import {TestBed} from '@angular/core/testing';
import {it,expect,vi} from 'vitest';
import {StudentManager} from './student-manager';
async function setup(protected_admin:boolean){
 const f=TestBed.createComponent(StudentManager);
 const profile={id:'one',full_name:'Sample',account_status:'active',protected_admin,completed:1};
 const res={total:1,completed:1,accuracy:0,profile,items:[{id:'x',title:'OTET 01',started_at:'2026-12-19T08:00:00Z',score:0,max_score:4,right_count:0,wrong_count:1,question_count:4}]};
 const rpc=vi.fn((key:string)=>({abortSignal:async()=>({data:key==='admin_students'?{total:1,items:[profile]}:res})}));
 f.componentRef.setInput('db',{rpc});
 const el=f.nativeElement as HTMLElement;
 const render=async()=>{f.detectChanges();await f.whenStable();f.detectChanges();};
 await render();
 const click=async(text:string)=>{
 const btn=Array.from(el.querySelectorAll('button')).find(b=>b.textContent.includes(text))!;
 btn.click();await render();};
 await click('View profile');
 return {el,click,rpc};
}
it('keeps zero scores and protects admin accounts',async()=>{
 const {el}=await setup(true);
 expect(el.textContent).toContain('0.00 / 4.00');
 expect(el.textContent).toContain('3 skipped');
 expect(el.textContent).toContain('Protected admin account');
 expect(el.textContent).not.toContain('Suspend access');
});
it('does not change access when suspension is cancelled',async()=>{
 const {el,click,rpc}=await setup(false);
 await click('Suspend access');
 expect(el.textContent).toContain('Confirm suspension');
 await click('Cancel');
 expect(rpc.mock.calls.map(c=>c[0])).not.toContain('admin_student_status');
});
