import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'WichtelApp – Werbefreies Online-Wichteln',
    loadComponent: () => import('./pages/create-round/create-round').then((m) => m.CreateRoundPage),
  },
  {
    path: 'r/:slug/joined/:participantId',
    title: 'Teilnahme bestätigt – WichtelApp',
    loadComponent: () => import('./pages/round/round').then((m) => m.RoundPage),
  },
  {
    path: 'r/:slug',
    title: 'Wichtelrunde – WichtelApp',
    loadComponent: () => import('./pages/round/round').then((m) => m.RoundPage),
  },
  {
    path: 'r/:slug/admin/:adminToken/links',
    title: 'Links zur Wichtelrunde – WichtelApp',
    loadComponent: () => import('./pages/links/links').then((m) => m.LinksPage),
  },
  {
    path: 'r/:slug/admin/:adminToken',
    title: 'Admin-Lobby – WichtelApp',
    loadComponent: () => import('./pages/admin/admin').then((m) => m.AdminPage),
  },
  {
    path: '**',
    title: 'Nicht gefunden – WichtelApp',
    loadComponent: () => import('./pages/not-found').then((m) => m.NotFoundPage),
  },
];
