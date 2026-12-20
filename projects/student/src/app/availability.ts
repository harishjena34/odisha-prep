import { Component, input } from '@angular/core';

@Component({
  selector: 'availability-notice',
  template: `
    <div role="status">
      <svg viewBox="0 0 104 84" aria-hidden="true">
        <circle cx="51" cy="43" r="38" fill="#daeee3"/>
        <g stroke="#11584b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
          @if (kind()==='plans') {
            <rect x="21" y="19" width="59" height="38" rx="6" fill="#ffcf78" transform="rotate(-12 50 38)"/>
            <rect x="22" y="28" width="62" height="39" rx="6" fill="#fffefa"/>
            <path d="M23 38h60M32 54h14m-14 5h8" fill="none"/>
            <circle cx="69" cy="53" r="7" fill="#ffcf78"/>
          } @else {
            <rect x="29" y="13" width="42" height="55" rx="5" fill="#ffcf78" transform="rotate(-10 50 40)"/>
            <rect x="34" y="17" width="42" height="55" rx="5" fill="#fffefa"/>
            <path d="M44 30h20M44 39h15M44 48h10" fill="none"/>
            <circle cx="72" cy="58" r="13" fill="#116554"/>
            <path d="M72 51v7l5 3" stroke="white" fill="none"/>
          }
          <path d="M88 9v10m-5-5h10M11 51v6m-3-3h6" stroke="#bf7715"/>
        </g>
      </svg>
      @if (kind()==='plans') {
        <h2>No plans available yet</h2>
        <p>New test series and passes will appear here with prices and access details.</p>
      } @else if (kind()==='missing') {
        <h2>Exam unavailable</h2>
        <p>Choose another exam from the current catalogue.</p>
      } @else {
        <h2>Mock tests coming soon</h2>
        <p>When {{exam() ? exam() + ' ' : ''}}tests are published, you’ll see the number of questions, time limit and marks here.</p>
      }
      @if (otherTests()) {
        <a href="#tests">Browse all mock tests →</a>
      } @else {
        <a href="#exams">Explore exams →</a>
      }
    </div>
  `,
  styles: `
    :host{display:block;grid-column:1/-1;min-width:0;margin:16px 0}
    div{text-align:center;border:1px solid #cfe3d8;border-radius:20px;padding:clamp(20px,4vw,36px) 16px;background:linear-gradient(120deg,#eff8f2,#fffcf3);overflow-wrap:anywhere}
    svg{display:block;width:90px;margin:0 auto 12px}
    h2{font:400 clamp(25px,3vw,34px)/1.16 Fraunces,Georgia,serif;letter-spacing:-.7px;color:#123f37;margin:0}
    p{max-width:46ch;margin:10px auto 20px;color:#46645b;font-size:16px;line-height:1.55}
    a{display:inline-block;border-radius:11px;background:#106452;color:white;font-size:15px;font-weight:700;padding:12px 18px;text-decoration:none}
    a:hover{background:#0a4d40}
  `
})
export class AvailabilityNotice {
  readonly kind = input.required<'tests'|'plans'|'missing'>();
  readonly exam = input('');
  readonly otherTests = input(false);
}
