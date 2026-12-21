import { TestBed } from '@angular/core/testing';
import { expect, it, vi } from 'vitest';
import { QuestionBank } from './question-bank';
import { header, parseCSV } from './question-data';

function csv(count: number) {
  const rows = Array.from({length: count}, (_, i) =>
    'Math,,Odia,Easy,"ପ୍ରଶ୍ନ ' + (i + 1) + ', 1+1?",1,2,3,4,B,Two');
  return ['\uFEFF' + header, ...rows].join('\r\n');
}

it('rejects an oversized batch before preview', () => {
  expect(() => parseCSV(csv(101), ['Math'])).toThrow(/100/);
});

it('previews 100 UTF-8 questions and writes only after confirmation', async () => {
  const insert = vi.fn((rows: unknown[]) => ({
    select: async () => ({data: rows.map((_, i) => ({id: String(i)})), error: null}),
  }));
  const table = {
    select() { return this; },
    eq() { return this; },
    order() { return this; },
    range: async () => ({data: [], count: 0, error: null}),
    insert,
  };
  const f = TestBed.createComponent(QuestionBank);
  f.componentRef.setInput('db', {from: () => table});
  f.componentRef.setInput('exam', {id: 'exam1', name: 'OTET', subjects: ['Math']});
  const root = f.nativeElement as HTMLElement;
  const click = (label: string) => Array.from(root.querySelectorAll('button'))
    .find(b => b.textContent.trim() === label)!.click();
  f.detectChanges();
  await f.whenStable();
  f.detectChanges();
  click('Import CSV');
  f.detectChanges();
  const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
  const bytes = new TextEncoder().encode(csv(100));
  Object.defineProperty(input, 'files', {value: [{size: bytes.length, arrayBuffer: async () => bytes.buffer}]});
  input.dispatchEvent(new Event('change'));
  await f.whenStable();
  f.detectChanges();
  expect(root.querySelectorAll('.preview details')).toHaveLength(100);
  expect(insert).not.toHaveBeenCalled();
  const discard=vi.spyOn(window,'confirm').mockReturnValue(false);
  try{
    click('Cancel');
    f.detectChanges();
    input.dispatchEvent(new Event('change'));
    f.detectChanges();
    expect(discard).toHaveBeenCalledTimes(2);
    expect(root.querySelectorAll('.preview details')).toHaveLength(100);
    expect(insert).not.toHaveBeenCalled();
  }finally{discard.mockRestore();}
  click('Import 100 questions');
  await f.whenStable();
  f.detectChanges();
  expect(insert).toHaveBeenCalledTimes(1);
  const batch = insert.mock.calls[0][0];
  expect(batch).toHaveLength(100);
  expect(batch[99]).toMatchObject({exam_id: 'exam1', question: 'ପ୍ରଶ୍ନ 100, 1+1?', answer: 'B'});
  expect(root.textContent).toContain('100 question(s) added.');
});

it('selects only unused archived questions for permanent deletion',async()=>{
 const data=[{id:'used',question:'Used',options:[]},{id:'free',question:'Unused',options:[]}];
 const table={select(){return this;},eq(){return this;},order(){return this;},range:async()=>({data,count:2})};
 const rpc=vi.fn(async (_:string,x:any)=>({data:x.p_action==='check'?{used:'In use'}:{changed:1}}));
 const f=TestBed.createComponent(QuestionBank);
 f.componentRef.setInput('db',{from:()=>table,rpc});
 f.componentRef.setInput('exam',{id:'otet',name:'OTET',subjects:['Math']});
 const root=f.nativeElement as HTMLElement;
 const click=(text:string)=>Array.from(root.querySelectorAll('button')).find(b=>b.textContent.includes(text))!.click();
 f.detectChanges();await f.whenStable();f.detectChanges();
 click('View archived');
 await vi.waitFor(()=>{f.detectChanges();expect(root.textContent).toContain('In use');});
 click('Select unused');f.detectChanges();
 expect(root.textContent).toContain('Delete selected (1)');
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(true);
 try{
  click('Delete selected');
  expect(rpc).toHaveBeenCalledWith('manage_content',{p_kind:'question',p_action:'delete',p_ids:['free']});
  await vi.waitFor(()=>expect(rpc).toHaveBeenCalledTimes(3));
 }finally{confirm.mockRestore();}
});
