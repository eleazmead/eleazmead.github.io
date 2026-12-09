import { Routes } from '@angular/router';
import { HomeComponent } from './components/home/home.component';
import { AdminComponent } from './components/admin/admin.component';

export const routes: Routes = [
  { path: 'admin', component: AdminComponent },
  { path: '', component: HomeComponent },
  // Operator tool for the reception game. It must stay above the invitation hash route.
  {
    path: 'bingo',
    loadComponent: () =>
      import('./bingo/bingo-page/bingo-page.component').then((m) => m.BingoPageComponent),
  },
  // Card printing wizard (admin password) and the open serial check. Both sit above the hash route.
  {
    path: 'bingo/create',
    loadComponent: () =>
      import('./bingo/cards/create/bingo-create-page.component').then(
        (m) => m.BingoCreatePageComponent,
      ),
  },
  {
    path: 'bingo/verify',
    loadComponent: () =>
      import('./bingo/cards/verify/bingo-verify-page.component').then(
        (m) => m.BingoVerifyPageComponent,
      ),
  },
  {
    path: 'bingo/verify/:serial',
    loadComponent: () =>
      import('./bingo/cards/verify/bingo-verify-page.component').then(
        (m) => m.BingoVerifyPageComponent,
      ),
  },
  // The short link inside a card's QR code. Uppercase, which is what packs into the smallest code.
  ...['V/:serial', 'v/:serial'].map((path) => ({
    path,
    loadComponent: () =>
      import('./bingo/cards/verify/bingo-verify-page.component').then(
        (m) => m.BingoVerifyPageComponent,
      ),
  })),
  { path: ':rsvpHash', component: HomeComponent },
  { path: '**', redirectTo: '' },
];
