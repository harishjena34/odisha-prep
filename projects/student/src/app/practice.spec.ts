import {TestBed} from '@angular/core/testing';
import {it,expect,vi} from 'vitest';
import {Practice} from './practice';
it('starts, saves, flags, confirms and displays only the graded solution',async()=>{
  if (!HTMLDialogElement.prototype.showModal) HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  const f=TestBed.createComponent(Practice);
  const question={subject:'Math',question:'2+3?',options:['4','5','6','7']};
  const start={id:'attempt',state:'running',title:'Sample',points:1,penalty:0,remaining_ms:300000,answers:{},flags:{},questions:[question]};
  const replies=[{state:'new'},start,{...start,questions:undefined,answers:{0:'B'}},{...start,answers:{0:'B'},flags:{0:true}},
    {...start,answers:{0:'B'},state:'finished',score:1,correct:1,wrong:0,questions:[{...question,answer:'B',explanation:'Sample solution'}]}];
  const rpc=vi.fn((_name:string,_args:unknown)=>({abortSignal:async()=>({data:replies.shift()})}));
  f.componentRef.setInput('db',{rpc});
  f.componentRef.setInput('test',{id:'x',title:'Sample',question_count:1,duration_minutes:5,correct_points:1,penalty:0});
  const el=f.nativeElement as HTMLElement;
  const render=async()=>{await new Promise(r=>setTimeout(r,5));f.detectChanges();await f.whenStable();f.detectChanges();};
  const click=async(text:string)=>{
    const btn=Array.from(el.querySelectorAll('button')).find(b=>b.textContent.trim()===text)!;
    expect(btn).toBeTruthy();btn.click();await render();
  };
  f.detectChanges();await render();
  await click('Start test');
  expect(el.querySelectorAll('.choice')).toHaveLength(4);
  el.querySelectorAll<HTMLButtonElement>('.choice')[1].click();await render();
  expect(rpc).toHaveBeenCalledWith('practice_action',expect.objectContaining({p_choice:'B',p_index:0}));
  await click('Mark for review');
  expect(el.textContent).toContain('★');
  expect(el.textContent).not.toContain('Sample solution');
  await click('Submit test');
  await click('Submit now');
  expect(el.textContent).toContain('1.00 / 1.00');
  expect(el.textContent).toContain('Sample solution');
  f.destroy();
});
