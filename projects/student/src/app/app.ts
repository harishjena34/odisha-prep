import { Account } from './account';
import { Component, computed, signal } from '@angular/core';

type Category = 'Teaching' | 'Government';
interface Exam {
  id: string;
  name: string;
  subtitle: string;
  category: Category;
  subjects: string[];
  color: string;
}

@Component({
  selector: 'app-root',
  imports: [Account],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly category = signal<Category | 'All'>('All');
  protected readonly query = signal('');
  protected readonly selected = signal<Exam | null>(null);
  protected readonly exams: Exam[] = [
    { id: 'otet', name: 'OTET', subtitle: 'Odisha Teacher Eligibility Test', category: 'Teaching', subjects: ['Pedagogy', 'Language', 'Mathematics'], color: 'green' },
    { id: 'osstet', name: 'OSSTET', subtitle: 'Odisha Secondary School Teacher Eligibility Test', category: 'Teaching', subjects: ['Pedagogy', 'Language', 'Subject knowledge'], color: 'blue' },
    { id: 'junior-teacher', name: 'Junior Teacher', subtitle: 'Teacher recruitment preparation', category: 'Teaching', subjects: ['Teaching aptitude', 'Reasoning', 'General knowledge'], color: 'amber' },
    { id: 'ossc-cgl', name: 'OSSC CGL', subtitle: 'Combined Graduate Level preparation', category: 'Government', subjects: ['Reasoning', 'Mathematics', 'General knowledge'], color: 'blue' },
    { id: 'ossc-chsl', name: 'OSSC CHSL', subtitle: 'Combined Higher Secondary Level preparation', category: 'Government', subjects: ['Reasoning', 'Mathematics', 'Language'], color: 'green' },
    { id: 'osssc', name: 'OSSSC', subtitle: 'Revenue and other recruitment preparation', category: 'Government', subjects: ['Arithmetic', 'General knowledge', 'Reasoning'], color: 'amber' }
  ];
  protected readonly filtered = computed(() => {
    const q = this.query().toLowerCase().trim();
    return this.exams.filter(exam =>
      (this.category() === 'All' || this.category() === exam.category) &&
      (!q || [exam.name, exam.subtitle, ...exam.subjects].join(' ').toLowerCase().includes(q))
    );
  });
  protected chooseCategory(category: Category | 'All'): void {
    this.category.set(category);
    this.selected.set(null);
  }
}
