import { supabaseConfig } from './supabase.config';
import { TestBed } from '@angular/core/testing';
import { App } from './app';

// Render navigation without opening a real auth session or fetching the live catalogue.
const originalConfig = { ...supabaseConfig };
beforeEach(() => {
  Object.assign(supabaseConfig, { url: '', publishableKey: '' });
});
afterEach(() => {
  Object.assign(supabaseConfig, originalConfig);
});

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
    })
      .compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render title', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Prepare with purpose.');
  });
});

describe('Student navigation',()=>{
  it('filters the published papers and displays the correct exam',async()=>{
    const {Catalogue}=await import('./catalogue');
    const fixture=TestBed.createComponent(App);
    const catalogue=TestBed.inject(Catalogue);
    const common={title:'Paper',duration_minutes:10,correct_points:1,question_count:10,penalty:0};
    catalogue.exams.set([
      {name:'OTET',id:'ot',category:'Teaching',color:'green',subtitle:'Teacher eligibility',subjects:['Odia'],
       mock_tests:[{...common,id:'a',requires_access:true},{...common,id:'b',requires_access:false}]},
      {name:'OSSC',id:'os',category:'Government',color:'blue',subtitle:'Recruitment',subjects:[],mock_tests:[{...common,id:'c',requires_access:false}]}
    ]);
    catalogue.status.set('ready');
    const app=fixture.componentInstance;
    app.route.set('#tests/ot');
    fixture.detectChanges();
    expect(app.papers().map(t=>t.id)).toEqual(['b','a']);
    expect(fixture.nativeElement.textContent).toContain('No negative marking');
    app.access.set('Paid');expect(app.papers().map(t=>t.id)).toEqual(['a']);
    app.route.set('#tests');app.access.set('Free');app.search.set('ossc');
    expect(app.papers().map(t=>t.id)).toEqual(['c']);
    app.route.set('#plans');fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Plans & passes');
  });
});

describe('Public policies and support', () => {
  it('links all four pages from the footer and keeps the catalogue off support pages', () => {
    const f = TestBed.createComponent(App);
    f.detectChanges();
    const root = f.nativeElement as HTMLElement;
    for (const hash of ['#privacy','#terms','#refunds','#contact']) {
      expect(root.querySelector('footer a[href="'+hash+'"]')).toBeTruthy();
      f.componentInstance.route.set(hash);
      f.detectChanges();
      expect(f.componentInstance.page()).toBe('support');
      expect(root.querySelector('.hero, .catalogue, .subpage')).toBeNull();
    }
    f.componentInstance.route.set('#plans');
    f.detectChanges();
    for (const hash of ['#terms', '#refunds']) {
      expect(root.querySelector(`.subpage > p a[href="${hash}"]`)).toBeNull();
      expect(root.querySelector(`footer a[href="${hash}"]`)).toBeTruthy();
    }
  });

  it('renders each policy with email support and explains sandbox payments', async () => {
    const { SupportPageView } = await import('./support-page');
    const { pages } = await import('./support');
    const f = TestBed.createComponent(SupportPageView);
    const root = f.nativeElement as HTMLElement;
    for (const page of pages) {
      f.componentRef.setInput('page',page);
      f.detectChanges();
      expect(root.querySelector('h1')?.textContent).toBe(page.title);
      expect(root.querySelector('a[aria-current=page]')?.getAttribute('href')).toBe(page.hash);
      expect(root.textContent).not.toMatch(/run by an individual|an individual operates/i);
      expect(root.querySelector('a[href="mailto:general.inquirie@gmail.com"]')).toBeTruthy();
      expect(root.querySelector('a[href^="tel:"],a[href*="wa.me"]')).toBeNull();
      if (page.hash==='#refunds') expect(root.textContent).toContain('No money is collected');
    }
  });
});

it('separates unpublished tests, missing exams and filtered results', async () => {
  const { Catalogue } = await import('./catalogue');
  const f = TestBed.createComponent(App);
  const app = f.componentInstance;
  const root = f.nativeElement as HTMLElement;
  const catalogue = TestBed.inject(Catalogue);
  app.route.set('#tests');
  catalogue.status.set('ready');
  f.detectChanges();
  expect(root.textContent).toContain('Mock tests coming soon');
  expect(root.querySelector('.tools, .empty')).toBeNull();
  app.route.set('#tests/ot');
  f.detectChanges();
  expect(root.textContent).toContain('Exam unavailable');
  const exam = {id:'ot', name:'OTET', category:'Teaching' as const, color:'green', subtitle:'', subjects:[], mock_tests:[]};
  const paper = {id:'a',title:'Paper',duration_minutes:10,correct_points:1,question_count:10,penalty:0,requires_access:false};
  catalogue.exams.set([exam,{...exam,id:'b',name:'OSSTET',mock_tests:[paper]}]);
  f.detectChanges();
  expect(root.querySelector('availability-notice a')?.getAttribute('href')).toBe('#tests');
  catalogue.exams.set([{...exam,mock_tests:[paper]}]);
  app.access.set('Paid');
  app.search.set('other');
  f.detectChanges();
  expect(root.querySelector('availability-notice')).toBeNull();
  root.querySelector<HTMLButtonElement>('.empty button')!.click();
  f.detectChanges();
  expect(app.route()).toBe('#tests/ot');
  expect(root.querySelector('.paper')).toBeTruthy();
  catalogue.status.set('failed');
  catalogue.exams.set([]);
  f.detectChanges();
  expect(root.querySelector('availability-notice')).toBeNull();
  expect(root.querySelector('.reload [role=alert]')).toBeTruthy();
});
