import {TestBed} from '@angular/core/testing';
import {it,expect,vi} from 'vitest';
import {AttemptHistory} from './attempt-history';
const row={id:'old',title:'OTET 01',started_at:'2026-12-19T08:00:00Z',finished_at:'2026-12-19T08:01:00Z',score:0,max_score:4,right_count:0,wrong_count:1,question_count:4};
async function mount(data:unknown){
  const f=TestBed.createComponent(AttemptHistory);
  const rpc=vi.fn((name:string)=>({abortSignal:async()=>({data:name==='my_practice_history'?data:{
    id:'old',answers:{0:'A'},questions:[{question:'2 + 3?',answer:'B',options:['4','5','6','7'],explanation:'Sample solution'}]
  }})}));
  f.componentRef.setInput('db',{rpc});
  f.detectChanges();await f.whenStable();f.detectChanges();
  return {f,el:f.nativeElement as HTMLElement,rpc};
}
it('shows a historical zero score, skipped count and on-demand solution',async()=>{
 const {f,el,rpc}=await mount({total:1,completed:1,accuracy:0,items:[row]});
 expect(el.textContent).toContain('0.00 / 4.00');
 expect(el.textContent).toContain('3 skipped');
 expect(el.textContent).not.toContain('Sample solution');
 el.querySelector<HTMLButtonElement>('article button')!.click();
 await f.whenStable();f.detectChanges();
 expect(rpc).toHaveBeenCalledWith('my_practice_review',{p_attempt:'old'});
 expect(el.textContent).toContain('Sample solution');
});
it('shows resume rather than solutions for an open test',async()=>{
 const {el}=await mount({total:1,completed:0,accuracy:null,items:[{...row,finished_at:null,score:null,deadline:row.finished_at}]});
 expect(el.textContent).toContain('Resume test');
 expect(el.textContent).not.toContain('Review answers');
});
