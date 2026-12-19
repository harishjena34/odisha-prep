import {TestBed} from '@angular/core/testing';
import {PerformancePanel} from './performance-panel';
import {vi} from 'vitest';
describe('Student performance',()=>{
 async function mount(changes:object={}){
  const point={title:'OTET',finished_at:'2026-01-02T01:00:00Z',maximum:10,score:6,pct:60,seconds:90};
  const data={tests:1,attempts:2,correct:7,wrong:4,skipped:9,accuracy:63.6,avg_pct:25,total_seconds:180,avg_seconds:90,timeouts:0,
   editions:[{test_id:'test',revision:3,title:'OTET',attempts:2}],
   subjects:[{subject:'Math',correct:5,wrong:0,skipped:5,accuracy:100},{subject:'Odia',correct:2,wrong:4,skipped:4,accuracy:33.3}],
   recent:[{...point,pct:-10,score:-1},point],ranking:{title:'OTET',revision:3,best:6,position:2,size:4,percentile:50},...changes};
  const rpc=vi.fn(async()=>({data}));
  const f=TestBed.createComponent(PerformancePanel);
  f.componentRef.setInput('db',{rpc});f.detectChanges();await f.whenStable();f.detectChanges();
  return {f,rpc,root:f.nativeElement as HTMLElement};
 }
 it('changes the selected attempt, including penalties',async()=>{
  const {root,f}=await mount();
  expect(root.textContent).toContain('1m 30s');
  root.querySelector<HTMLButtonElement>('.plot button')!.click();f.detectChanges();
  expect(root.querySelector('.detail')!.textContent).toContain('-1 / 10');
  expect(root.textContent).toContain('Strongest · Math');
  expect(root.textContent).toContain('Practise next · Odia');
 });
 it('filters by version and sends no student id',async()=>{
  const {f,rpc}=await mount();
  await f.componentInstance.load('test_3');
  expect(rpc).toHaveBeenLastCalledWith('my_performance',{p_test:'test',p_revision:3});
 });
 it('shows no invented percentile or strengths for sparse data',async()=>{
  const {root}=await mount({ranking:{size:1,best:0},subjects:[],accuracy:null});
  expect(root.textContent).toContain('another active student');
  expect(root.querySelector('.good')).toBeNull();
  expect(root.querySelector('.highlight')!.textContent).toContain('—');
 });
 it('gives a new student a starting point',async()=>{
  const {root}=await mount({attempts:0,recent:[],editions:[]});
  expect(root.textContent).toContain('Finish a mock test');
 });
});
