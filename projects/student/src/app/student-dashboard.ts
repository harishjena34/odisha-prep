import {Component,input,output} from '@angular/core';
import type {SupabaseClient, User} from '@supabase/supabase-js';
import {StudentProfile} from './student-profile';
import {AttemptHistory} from './attempt-history';
import {PerformancePanel} from './performance-panel';

import {tabs, type Section} from './dashboard-nav';

@Component({
  selector:'student-dashboard',
  imports:[StudentProfile, AttemptHistory, PerformancePanel],
  templateUrl:'./student-dashboard.html',
  styleUrl:'./student-dashboard.css'
})
export class StudentDashboard {
  readonly tabs=tabs;
  readonly student=input.required<User>();
  readonly db=input.required<SupabaseClient>();
  readonly section=input.required<Section>();
  readonly busy=input(false);
  readonly error=input('');
  readonly signOut=output<void>();
}
