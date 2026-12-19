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
