import {expect,it} from 'vitest';
import {header,parseCSV} from './question-data';
const example='Math,,Odia,Easy,"ଓଡ଼ିଆ, 1+1?",1,2,3,4,B,"Two\nlines"';
const parse=(rows:string)=>parseCSV('\uFEFF'+header+'\r\n'+rows,['Math']);
it('parses Unicode, BOM, commas and newlines',()=>{
  const [q]=parse(example);
  expect(q.question).toBe('ଓଡ଼ିଆ, 1+1?');
  expect(q.explanation).toBe('Two\nlines');
  expect(q.options[1]).toBe('2');
});
it('blocks repeated rows',()=>expect(()=>parse(example+'\n'+example)).toThrow(/Duplicate/));
it('checks subjects',()=>expect(()=>parse(example.replace('Math','X'))).toThrow(/subject/));
it('checks answer',()=>expect(()=>parse(example.replace(',B,',',Z,'))).toThrow(/correct/));
it('checks four options',()=>expect(()=>parse(example.replace('1,2,','2,2,'))).toThrow(/four/));
it('checks broken quotes',()=>expect(()=>parse(example.slice(0,-1))).toThrow(/closed/));
