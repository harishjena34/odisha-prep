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
    app.access.set('Paid');expect(app.papers().map(t=>t.id)).toEqual(['a']);
    app.route.set('#tests');app.access.set('Free');app.search.set('ossc');
    expect(app.papers().map(t=>t.id)).toEqual(['c']);
    app.route.set('#plans');fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Plans & passes');
  });
});
