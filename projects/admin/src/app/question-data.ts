export interface Item {
  subject:string;chapter:string;language:string;difficulty:string;question:string;
  options:string[];answer:string;explanation:string;
}
export interface Saved extends Item {id:string;archived:boolean;updated_at:string}
export const header='subject,chapter,language,difficulty,question,A,B,C,D,answer,explanation';
export function fields(q:Item):string[]{
  return [q.subject,q.chapter,q.language,q.difficulty,q.question,...q.options,q.answer,q.explanation];
}
export function validate(raw:string[],subjects:string[]):Item{
  if(raw.length!==11)throw Error('Expected 11 columns. Enclose text containing commas in quotes.');
  const row=raw.map(v=>v.trim());
  const [subject,chapter,language,difficulty,question,a,b,c,d,key,explanation]=row;
  const options=[a,b,c,d],answer=key.toUpperCase();
  if(!subjects.includes(subject))throw Error('Use a subject listed for this exam.');
  if(!['English','Odia'].includes(language))throw Error('Language must be English or Odia.');
  if(!['Easy','Medium','Hard'].includes(difficulty))throw Error('Use Easy, Medium or Hard.');
  if(!question || question.length>4000)throw Error('Enter a question of 1–4000 characters.');
  if(options.some(v=>!v||v.length>1200)||new Set(options).size!==4)throw Error('Enter four different options of 1–1200 characters.');
  if(!/^[ABCD]$/.test(answer))throw Error('Select the correct option A, B, C or D.');
  if(chapter.length>150||explanation.length>5000)throw Error('Chapter or explanation is too long.');
  return {subject,chapter,language,difficulty,question,options,answer,explanation};
}
export function parseCSV(text:string,subjects:string[]):Item[]{
  const rows:string[][]=[];
  let row:string[]=[],cell='',quoted=false,endQuote=false;
  const src=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')+'\n';
  for(let i=0;i<src.length;i++){
    const ch=src[i];
    if(quoted){
      if(ch!=='"')cell+=ch;
      else if(src[i+1]==='"'){cell+='"';i++;}
      else{quoted=false;endQuote=true;}
    } else if(ch===','||ch==='\n'){
      row.push(cell);cell='';endQuote=false;
      if(row.length>11)throw Error('Too many columns in record '+(rows.length+1));
      if(ch==='\n'){
        if(row.length>1||row[0].trim())rows.push(row);
        if(rows.length>101)throw Error('Import up to 100 questions at once.');
        row=[];
      }
    }else if(endQuote)throw Error('Unexpected text after a closing quote.');
    else if(ch==='"'&&!cell)quoted=true;
    else cell+=ch;
  }
  if(quoted)throw Error('A quoted field is not closed.');
  if(rows.shift()?.map(x=>x.trim()).join(',')!==header)throw Error('Use the exact CSV template header.');
  if(!rows.length)throw Error('Add questions below the header.');
  const seen=new Set<string>();
  return rows.map((raw,i)=>{
    try{
      const q=validate(raw,subjects);
      const id=JSON.stringify([q.language,q.subject,q.question.replace(/\s+/g,' ')]);
      if(seen.has(id))throw Error('Duplicate question in this file.');
      seen.add(id);
      return q;
    }catch(e){throw Error('Record '+(i+2)+': '+(e as Error).message);}
  });
}
