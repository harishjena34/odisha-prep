import { Component, input } from '@angular/core';
import { pages, supportEmail, type SupportPage } from './support';

@Component({
  selector: 'support-page',
  templateUrl: './support-page.html',
  styleUrl: './support-page.css',
})
export class SupportPageView {
  readonly page = input.required<SupportPage>();
  readonly pages = pages;
  readonly email = supportEmail;
}
