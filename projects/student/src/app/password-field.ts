import { Component, DestroyRef, inject, input, signal, viewChild, ElementRef } from '@angular/core';

@Component({
  selector: 'password-field',
  template: `
    <label>{{ label() }}
      <input #field [type]="visible() ? 'text' : 'password'" [name]="fieldName()"
        [autocomplete]="newPassword() ? 'new-password' : 'current-password'"
        [minLength]="newPassword() ? 8 : 1" required>
    </label>
    <button type="button" [disabled]="disabled()" (click)="visible.set(!visible())"
      [attr.aria-label]="action()" [title]="action()">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M2 12Q6 4.5 12 4.5T22 12Q18 19.5 12 19.5T2 12Z"/>
        <circle cx="12" cy="12" r="3.2"/>
        @if (visible()) { <path d="M3 3L21 21" stroke="white" stroke-width="4"/><path d="M3 3L21 21"/> }
      </svg>
      {{ visible() ? 'Hide' : 'Show' }}
    </button>
  `,
  styles: `
    :host{position:relative;display:block;margin-top:14px}
    label{display:block;font-weight:600;font-size:14px}
    input{display:block;width:100%;box-sizing:border-box;margin-top:6px;border:1px solid #b7cec5;
      border-radius:9px;height:48px;padding:0 88px 0 12px;color:#143b32;background:white;
      font:inherit;font-weight:400;font-size:16px}
    input::-ms-reveal{display:none}
    button{position:absolute;bottom:2px;right:2px;display:flex;align-items:center;justify-content:center;
      gap:5px;height:44px;width:80px;padding:0;background:transparent;color:#116754;
      font:inherit;font-size:13px;font-weight:700;cursor:pointer;border:0;border-radius:8px}
    button:hover{background:#eef6f3}
    button:focus-visible{outline:2px solid #116754;outline-offset:-3px}
    button:disabled{opacity:.55;cursor:default}
  `
})
export class PasswordField {
  readonly label = input('Password');
  readonly fieldName = input('password');
  readonly newPassword = input(false);
  readonly disabled = input(false);
  protected readonly visible = signal(false);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly destroy = inject(DestroyRef);

  protected action() {
    const target = this.fieldName() === 'confirm' ? 'password confirmation' : 'password';
    return (this.visible() ? 'Hide ' : 'Show ') + target;
  }

  ngAfterViewInit() {
    const form = this.field().nativeElement.form;
    const hide = () => this.visible.set(false);
    form?.addEventListener('reset', hide);
    form?.addEventListener('submit', hide);
    this.destroy.onDestroy(() => {
      form?.removeEventListener('reset', hide);
      form?.removeEventListener('submit', hide);
    });
  }
}
