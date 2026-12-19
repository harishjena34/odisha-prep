import { Plans } from './plans';
import { Practice, type TestInfo } from './practice';
import { Account } from './account';
import { Component, inject, computed, signal } from '@angular/core';

import { Catalogue, type Category } from './catalogue';

@Component({
  selector: 'app-root',
  imports: [Account, Practice, Plans],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected practice = signal<TestInfo|null>(null);
  protected readonly category = signal<Category | 'All'>('All');
  protected readonly query = signal('');
  protected readonly selected = signal<string | null>(null);
  protected readonly catalogue = inject(Catalogue);
  protected readonly filtered = computed(() => {
    const q = this.query().toLowerCase().trim();
    return this.catalogue.exams().filter(exam =>
      (this.category() === 'All' || this.category() === exam.category) &&
      (!q || [exam.name, exam.subtitle, ...exam.subjects].join(' ').toLowerCase().includes(q))
    );
  });
  protected chooseCategory(category: Category | 'All'): void {
    this.category.set(category);
    this.selected.set(null);
  }
}
