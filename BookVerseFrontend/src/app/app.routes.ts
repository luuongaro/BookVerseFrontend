import { Routes } from '@angular/router';
import { Home } from './features/home/pages/home/home';
import { Login } from './features/auth/pages/login/login';
import { Register } from './features/auth/pages/register/register';
import { Dashboard } from './features/dashboard/pages/dashboard/dashboard';
import { Profile } from './features/profile/pages/profile/profile';
import { MyLibrary } from './features/library/pages/my-library/my-library';
import { GoogleBookSearch } from './features/google-books/pages/google-book-search/google-book-search';
import { RoleManagement } from './features/roles/pages/role-management/role-management';
import { booksRoutes } from './features/books/books.routes';
import { groupsRoutes } from './features/groups/groups.routes';
import { reviewsRoutes } from './features/reviews/reviews.routes';
import { reviewReportsRoutes } from './features/reviews/review-reports.routes';
import { storiesRoutes } from './features/stories/stories.routes';
import { adminGuard } from './core/guards/admin.guard';
import { authenticatedGuard } from './core/guards/session-role.guard';
import { AuthenticatedLayout } from './shared/components/authenticated-layout/authenticated-layout';

export const routes: Routes = [
  { path: '', component: Home, pathMatch: 'full' },
  { path: 'login', component: Login },
  { path: 'register', component: Register },
  {
    path: 'forgot-password',
    loadComponent: () => import('./features/auth/pages/password-recovery/password-recovery').then(m => m.PasswordRecovery),
    data: { mode: 'request' },
  },
  {
    path: 'reset-password',
    loadComponent: () => import('./features/auth/pages/password-recovery/password-recovery').then(m => m.PasswordRecovery),
    data: { mode: 'reset' },
  },

  {
    path: '',
    component: AuthenticatedLayout,
    canActivate: [authenticatedGuard],
    children: [
      { path: 'dashboard', component: Dashboard },
      { path: 'profile', component: Profile },
      { path: 'notifications', loadComponent: () => import('./features/notifications/notifications').then(m => m.Notifications) },
      { path: 'users', loadComponent: () => import('./features/profile/pages/community/community').then((m) => m.Community) },
      { path: 'users/:id/library', loadComponent: () => import('./features/library/pages/reader-library/reader-library').then((m) => m.ReaderLibrary) },
      { path: 'users/:id', loadComponent: () => import('./features/profile/pages/public-profile/public-profile').then((m) => m.PublicProfile) },
      { path: 'library', component: MyLibrary },
      { path: 'reading-goals', loadComponent: () => import('./features/reading-goals/reading-goals').then(m => m.ReadingGoals) },
      {
        path: 'writer',
        loadChildren: () => import('./features/stories/writer.routes').then((m) => m.writerRoutes),
      },
      { path: 'stories', children: storiesRoutes },
      { path: 'groups', children: groupsRoutes },
      { path: 'books', children: booksRoutes },
      { path: 'google-books', component: GoogleBookSearch },
      { path: 'reviews', children: reviewsRoutes },
      { path: 'reports', children: reviewReportsRoutes },
      {
        path: 'role-management',
        component: RoleManagement,
        canActivate: [adminGuard],
      },
    ],
  },

  { path: '**', redirectTo: '' },
];
