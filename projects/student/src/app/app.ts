import { dashboardSection } from './dashboard-nav';
import { StudentDashboard } from './student-dashboard';
import { AvailabilityNotice } from './availability';
import {PublicPricing} from './public-pricing';
import {pages} from './support';
import {SupportPageView} from './support-page';
import {SiteFooter} from './site-footer';
import { Plans } from './plans';
import { Practice, type TestInfo } from './practice';
import { Account } from './account';
import { Component, HostListener, inject, computed, signal } from '@angular/core';

import { Catalogue, type Category } from './catalogue';

@Component({
  selector: 'app-root',
  imports: [StudentDashboard, AvailabilityNotice, Account, Practice, Plans, SiteFooter, SupportPageView, PublicPricing],
  templateUrl: './app.html',
  styleUrls: ['./app.css', './catalogue-and-responsive.css'],
})
export class App {
  readonly route = signal(window.location.hash);
  readonly support = computed(() => pages.find(item => item.hash === this.route()));
  readonly dashboard = computed(() => dashboardSection(this.route()));
  readonly page = computed(()=>this.dashboard()?'dashboard':this.support()?'support':this.route()==='#plans'?'plans':this.route().startsWith('#tests')?'tests':'home');
  readonly examId = computed(()=>this.page()==='tests'?this.route().split('/')[1]||'':'');
  readonly current = computed(()=>this.catalogue.exams().find(e=>e.id===this.examId()));
  readonly access = signal<'All'|'Free'|'Paid'>('All');
  readonly levels = ['All','Free','Paid'] as const;
  readonly groups=computed(()=>['All',...this.catalogue.categories().map(c=>c.name)]);
  readonly description=computed(()=>this.catalogue.categories().find(c=>c.name===this.category())?.description);
  readonly search = signal('');
  readonly anyTests = computed(() => this.catalogue.exams().some(e => e.mock_tests.length > 0));
  readonly hasTests = computed(() => this.examId() ? !!this.current()?.mock_tests.length : this.anyTests());
  private readonly publishedPapers = computed(() => this.catalogue.exams().flatMap(exam =>
    exam.mock_tests.map(test => ({...test, exam:exam.name, examId:exam.id, category:exam.category}))
  ));
  readonly latest = computed(() => this.publishedPapers()
    .map(test => ({test, time:Date.parse(test.created_at ?? '')}))
    .filter(row => Number.isFinite(row.time))
    .sort((a,b) => b.time - a.time || a.test.id.localeCompare(b.test.id))
    .slice(0,3).map(row => row.test));
  readonly papers = computed(()=>{
    const q=this.search().trim().toLowerCase();
    return this.publishedPapers()
      .filter(t=>(!this.examId()||this.examId()===t.examId)
       && (this.access()==='All'||t.requires_access===(this.access()==='Paid'))
       && (t.title+' '+t.exam).toLowerCase().includes(q))
      .sort((a,b)=>Number(a.requires_access)-Number(b.requires_access)||a.title.localeCompare(b.title,'en',{numeric:true}));
  });
  @HostListener('window:hashchange')
  navigate(){
    this.route.set(window.location.hash);
    this.access.set('All');this.search.set('');
    requestAnimationFrame(()=>{
      if(this.route()==='#exams')document.getElementById('exams')?.scrollIntoView();
      else window.scrollTo(0,0);
    });
  }
  protected practice = signal<TestInfo|null>(null);
  private readonly selected=signal<Category>('All');
  protected readonly category=computed(()=>this.groups().includes(this.selected())?this.selected():'All');
  protected readonly query = signal('');

  protected readonly catalogue = inject(Catalogue);
  protected readonly filtered = computed(() => {
    const q = this.query().toLowerCase().trim();
    return this.catalogue.exams().filter(exam =>
      (this.category() === 'All' || this.category() === exam.category) &&
      (!q || [exam.name, exam.subtitle, ...exam.subjects].join(' ').toLowerCase().includes(q))
    );
  });
  protected footerCategory(category: Category | 'All'){
    this.query.set('');
    this.chooseCategory(category);
    if(window.location.hash==='#exams')this.navigate();
    else window.location.hash='exams';
  }
  protected chooseCategory(category: Category | 'All'): void {
    this.selected.set(category);

  }
}
