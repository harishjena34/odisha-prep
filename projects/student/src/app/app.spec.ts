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

describe('Homepage catalogue', () => {
  const exam = {id:'ot', name:'OTET', category:'Teaching' as const, color:'green', subtitle:'Teaching', subjects:[], mock_tests:[]};
  async function home(){
    const {Catalogue} = await import('./catalogue');
    const f = TestBed.createComponent(App);
    const c = TestBed.inject(Catalogue);
    c.categories.set([{name:'Teaching',description:''},{name:'Government',description:''}]);
    c.exams.set([exam]);
    c.status.set('ready');
    f.componentInstance.route.set('#home');
    f.detectChanges();
    return {f,c,root:f.nativeElement as HTMLElement};
  }
  it('uses the category order in the catalogue and footer and clears retired filters',async()=>{
    const {f,c,root}=await home();
    c.categories.set([{name:'Banking',description:'Bank recruitment'},{name:'Teaching',description:''}]);
    f.detectChanges();
    const tab=root.querySelectorAll<HTMLButtonElement>('.catalogue .tabs button')[1];
    expect(tab.textContent).toBe('Banking');
    expect(root.querySelector('site-footer')?.textContent).toContain('Banking exams');
    tab.click();f.detectChanges();
    expect(root.querySelector('.category-description')?.textContent).toContain('Bank recruitment');
    c.categories.set([]);f.detectChanges();
    expect(root.querySelector('.exam')?.textContent).toContain('OTET');
    expect(root.querySelector('site-footer')?.textContent).not.toContain('Banking exams');
  });
  it('distinguishes an empty category from a search and hides latest when empty',async()=>{
    const {f,root} = await home();
    expect(root.querySelector('.soon')?.textContent).toContain('Coming Soon');
    expect(root.querySelector('.latest')).toBeNull();
    root.querySelectorAll<HTMLButtonElement>('.catalogue .tabs button')[2].click();
    f.detectChanges();
    expect(root.querySelector('.category-notice')?.textContent).toContain('Government exams coming soon');
    root.querySelector<HTMLButtonElement>('.category-notice button')!.click();
    f.detectChanges();
    expect(root.querySelector('.exam')).toBeTruthy();
    const search = root.querySelector<HTMLInputElement>('.catalogue input')!;
    search.value='unknown';
    search.dispatchEvent(new Event('input'));
    f.detectChanges();
    expect(root.querySelector('.empty')?.textContent).toContain('Clear filters');
    expect(root.querySelector('.category-notice')).toBeNull();
  });
  it('shows the three newest papers across exams and removes the section after unpublishing',async()=>{
    const {f,c,root}=await home();
    const paper=(n:number)=>({id:String(n),title:'Paper '+n,created_at:'2026-01-0'+n+'T10:00:00Z',
      duration_minutes:10,correct_points:1,question_count:10,penalty:0,requires_access:n===4});
    c.exams.set([{...exam,mock_tests:[paper(1),paper(3)]},
      {...exam,id:'os',name:'OSSC',category:'Government',mock_tests:[paper(4),paper(2)]}]);
    f.detectChanges();
    expect(Array.from(root.querySelectorAll('.latest h3'),e=>e.textContent)).toEqual(['Paper 4','Paper 3','Paper 2']);
    expect(root.querySelector('.latest .paid')?.textContent).toContain('Paid');
    expect(root.querySelector('.soon')).toBeNull();
    expect(root.querySelector('.latest a[href="#tests"]')).toBeTruthy();
    c.exams.set([exam]);
    f.detectChanges();
    expect(root.querySelector('.latest')).toBeNull();
  });
});

describe('Dashboard navigation', () => {
  it('keeps private panels off signed-out pages and hides catalogue controls', () => {
    const f = TestBed.createComponent(App);
    const root = f.nativeElement as HTMLElement;
    for (const section of ['profile', 'history', 'stats']) {
      f.componentInstance.route.set('#dashboard/' + section);
      f.detectChanges();
      expect(f.componentInstance.dashboard()).toBe(section);
      expect(root.querySelector('main')?.textContent).toContain('Sign in to see');
      expect(root.querySelector('student-dashboard, .reload, .hero')).toBeNull();
    }
    f.componentInstance.route.set('#dashboard/unknown');
    expect(f.componentInstance.page()).toBe('home');
  });

  it('links empty history and results back to mock tests', async () => {
    const {DashboardEmpty} = await import('./dashboard-empty');
    const f = TestBed.createComponent(DashboardEmpty);
    for (const kind of ['history','stats']) {
      f.componentRef.setInput('kind',kind);
      f.detectChanges();
      expect(f.nativeElement.querySelector('a').getAttribute('href')).toBe('#tests');
      expect(f.nativeElement.querySelector('h3').textContent).toContain(kind==='stats'?'first result':'No attempts');
    }
  });
});
