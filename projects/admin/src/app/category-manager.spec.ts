import {TestBed} from '@angular/core/testing';
import {it,expect,vi} from 'vitest';
import {CategoryManager} from './category-manager';

async function setup(){
 const rows=[{id:'a',name:'Teaching',description:'',sort_order:10,archived:true,revision:1,linked:1},
  {id:'b',name:'Government',description:'',sort_order:20,archived:false,revision:2,linked:0}];
 const rpc=vi.fn().mockResolvedValue({data:rows});
 const f=TestBed.createComponent(CategoryManager);
 f.componentRef.setInput('db',{rpc});
 f.detectChanges();await f.whenStable();f.detectChanges();
 const root=f.nativeElement as HTMLElement;
 const button=(name:string)=>Array.from(root.querySelectorAll('button')).find(b=>b.textContent.trim()===name)!;
 return {rpc,f,root,button,rows};
}

it('disables permanent deletion for archived categories with linked exams',async()=>{
 const {button,root,f,rpc}=await setup();
 button('Archived').click();f.detectChanges();
 expect(button('Delete').disabled).toBe(true);
 expect(root.textContent).toContain('Linked exams');
 button('Delete').click();expect(rpc).toHaveBeenCalledTimes(1);
});
it('uses a revision for edits and keeps the form after a duplicate name',async()=>{
 const {f,root,rpc,rows}=await setup();
 f.componentInstance.edit(rows[1]);
 rpc.mockResolvedValueOnce({error:{code:'P0001',message:'Name already exists'}});
 f.componentInstance.name=' Teaching ';
 await f.componentInstance.run('edit',rows[1]);f.detectChanges();
 expect(rpc).toHaveBeenLastCalledWith('admin_categories',expect.objectContaining({p_name:'Teaching',p_revision:2,p_id:'b'}));
 expect(root.textContent).toContain('Name already exists');
 expect(root.querySelector('form')).toBeTruthy();
});
