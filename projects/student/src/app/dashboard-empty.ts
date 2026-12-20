import {Component,input} from '@angular/core';

@Component({
 selector:'dashboard-empty',
 template:`
   <div role="status">
    <svg viewBox="0 0 120 90" aria-hidden="true">
     <circle cx="60" cy="45" r="43" fill="#e1f2e7"/>
     <g stroke="#145a4b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <rect x="30" y="20" width="58" height="57" rx="6" fill="#ffd184" transform="rotate(-9 59 48)"/>
      <rect x="35" y="15" width="58" height="58" rx="6" fill="#fffefa"/>
      @if(kind()==='history'){
       <path d="M46 29h33M46 40h23M46 51h15" fill="none"/>
       <circle cx="85" cy="61" r="16" fill="#116552"/>
       <path d="M85 52v9l6 4" stroke="white" fill="none"/>
      } @else {
       <path d="M48 60V48m15 12V40m15 20V31" stroke-width="7"/>
       <path d="M43 38l14-11 9 2 15-15" fill="none" stroke="#bf6a12"/>
      }
     </g>
    </svg>
    @if(kind()==='history'){
     <h3>No attempts yet</h3>
     <p>Start a mock test to track your attempts and review your answers here.</p>
    } @else {
     <h3>Your first result will appear here</h3>
     <p>Finish a mock test to see your score and accuracy by subject.</p>
    }
    <a href="#tests">Browse mock tests →</a>
   </div>
 `,
 styles:`
   div{text-align:center;padding:28px 5%;background:#f5f9f4;border-radius:16px;margin-top:20px}
   svg{width:104px}
   h3{font:400 clamp(23px,3vw,31px)/1.2 Fraunces,Georgia,serif;letter-spacing:-.7px;margin:12px 0}
   p{max-width:39ch;margin:auto;color:#47665d;font-size:15px}
   a{display:inline-block;border-radius:10px;background:#0e6253;color:white;padding:13px 18px;font-size:14px;font-weight:bold;margin-top:20px}
   a:hover{background:#073f36}
 `
})
export class DashboardEmpty { readonly kind=input.required<'history'|'stats'>(); }
