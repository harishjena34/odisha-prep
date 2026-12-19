import {TestBed} from '@angular/core/testing';
import {it,expect,vi} from 'vitest';
import {MockBuilder} from './mock-builder';

it('saves a draft with four selected questions in order',async()=>{
 const f=TestBed.createComponent(MockBuilder);
 const questions=[1,2,3,4].map(n=>({id:String(n),question:'Q'+n,subject:'Math',language:'English'}));
 const exams:any={order:async()=>({data:[]})};
 exams.select=exams.eq=()=>exams;
 const bank:any={range:async()=>({data:questions,count:4})};
 bank.order=bank.eq=bank.select=()=>bank;
 const rpc=vi.fn().mockResolvedValue({error:null});
 f.componentRef.setInput('exam',{id:'otet',name:'OTET',published:true,subjects:['Math']});
 f.componentRef.setInput('db',{rpc,from:(table:string)=>table==='exam_questions'?bank:exams});
 const render=async()=>{await new Promise(resolve=>setTimeout(resolve,10));f.detectChanges();await f.whenStable();f.detectChanges();};
 await render();
 const el=f.nativeElement as HTMLElement;
 Array.from(el.querySelectorAll('button')).find(b=>b.textContent.includes('Create mock'))!.click();
 await render();await render();
 const input=el.querySelector<HTMLInputElement>('#settings input')!;
 input.value='Mock 01';input.dispatchEvent(new Event('input'));
 el.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach(c=>c.click());
 await render();
 expect(el.textContent).toContain('4 questions');
 el.querySelector<HTMLButtonElement>('button[form=settings]')!.click();
 await render();
 expect(rpc).toHaveBeenCalledWith('save_mock_draft',expect.objectContaining({p_title:'Mock 01',p_questions:['1','2','3','4'],p_minutes:5,p_penalty:0}));
});
