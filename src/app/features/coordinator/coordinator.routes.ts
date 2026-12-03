import { Routes } from '@angular/router';
import { roleGuard } from '../../core/guards/role.guard';
import { CoordinatorAssignComponent } from './assign/coordinator-assign.component';
import { CoordinatorAllocationPlansComponent } from './allocation-plans/coordinator-allocation-plans.component';
import { CoordinatorDashboardComponent } from './dashboard/coordinator-dashboard.component';
import { CoordinatorDuplicateRequestsComponent } from './duplicate-requests/coordinator-duplicate-requests.component';
import { CoordinatorVolunteersComponent } from './volunteers/coordinator-volunteers.component';

export const coordinatorRoutes: Routes = [
  { path: 'requests', component: CoordinatorDashboardComponent },
  {
    path: 'plans',
    component: CoordinatorAllocationPlansComponent,
    canActivate: [roleGuard],
    data: { roles: ['Coordinator', 'Admin'] }
  },
  {
    path: 'duplicates',
    component: CoordinatorDuplicateRequestsComponent,
    canActivate: [roleGuard],
    data: { roles: ['Coordinator', 'Admin'] }
  },
  { path: 'assign', component: CoordinatorAssignComponent },
  { path: 'volunteers', component: CoordinatorVolunteersComponent },
  { path: 'dashboard', redirectTo: 'requests', pathMatch: 'full' },
  { path: '', pathMatch: 'full', redirectTo: 'requests' }
];
