import {TestBed} from '@angular/core/testing';
import {expect,it,vi} from 'vitest';
import {ExamManager} from './exam-manager';
it('loads a draft and publishes it on request',async()=>{
 const row={id:'1',name:'OTET',category:'Teaching',subtitle:'Sample',published:false,subjects:[]};
 const builder:any={order:async()=>({data:[row]}),single:async()=>{row.published=true;return {error:null}}};
 builder.eq=builder.select=()=>builder;
 builder.update=vi.fn(()=>builder);
 const f=TestBed.createComponent(ExamManager);
 f.componentRef.setInput('db',{from:()=>builder});
 f.detectChanges();await f.whenStable();f.detectChanges();
 const root=f.nativeElement as HTMLElement;
 expect(root.textContent).toContain('Draft');
 root.querySelector<HTMLButtonElement>('.exam button:last-child')!.click();
 await f.whenStable();f.detectChanges();
 expect(builder.update).toHaveBeenCalledWith({published:true});
 expect(root.textContent).toContain('Unpublish');
});

it('keeps edits if discard is declined and closes after confirmation',async()=>{
 const f=TestBed.createComponent(ExamManager);
 f.componentRef.setInput('db',{from:(table:string)=>({select:()=>table==='exam_categories'?{order:()=>({order:async()=>({data:[{name:'Banking'}]})})}:{order:async()=>({data:[]})}})});
 f.detectChanges();await f.whenStable();f.detectChanges();
 const root=f.nativeElement as HTMLElement;
 root.querySelector<HTMLButtonElement>('button')!.click();
 f.detectChanges();await f.whenStable();f.detectChanges();
 expect(root.querySelector('select')?.textContent).toContain('Banking');
 const name=root.querySelector<HTMLInputElement>('input[name=name]')!;
 name.value='OTET';name.dispatchEvent(new Event('input'));f.detectChanges();
 const cancel=root.querySelector<HTMLButtonElement>('form .muted')!;
 const confirm=vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
 try{
   cancel.click();f.detectChanges();
   expect(root.querySelector('form')).toBeTruthy();
   expect(name.value).toBe('OTET');
   cancel.click();f.detectChanges();
   expect(root.querySelector('form')).toBeNull();
   expect(confirm).toHaveBeenCalledTimes(2);
 }finally{confirm.mockRestore();}
});

it('keeps linked exams protected and asks before deleting an unused archive',async()=>{
 const rows=['used','unused'].map(id=>({id,name:id,category:'Teaching',subjects:[],archived_at:'2026-01-01'}));
 const rpc=vi.fn(async (_name:string,args:any)=>({data:args.p_action==='check'?{used:'Linked questions.'}:{changed:1}}));
 const f=TestBed.createComponent(ExamManager);
 f.componentRef.setInput('db',{from:()=>({select:()=>({order:async()=>({data:rows})})}),rpc});
 const root=f.nativeElement as HTMLElement;
 f.detectChanges();await vi.waitFor(()=>{f.detectChanges();expect(root.querySelector<HTMLButtonElement>('.alt')?.disabled).toBe(false);});
 expect(root.querySelector('.exam')).toBeNull();
 root.querySelector<HTMLButtonElement>('.alt')!.click();f.detectChanges();
 const buttons=root.querySelectorAll<HTMLButtonElement>('.danger');
 expect(buttons[0].disabled).toBe(true);
 expect(root.textContent).toContain('Linked questions.');
 const confirm=vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
 try{
  buttons[1].click();expect(rpc).toHaveBeenCalledTimes(1);
  buttons[1].click();
  expect(rpc).toHaveBeenCalledWith('manage_content',{p_action:'delete',p_kind:'exam',p_ids:['unused']});
  await vi.waitFor(()=>expect(rpc).toHaveBeenCalledTimes(3));
 }finally{confirm.mockRestore();}
});
