import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `
    <section class="card animate-fade-up space-y-4 text-center">
      <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sand text-xl">🧭</div>
      <h1 class="font-serif text-xl font-bold text-ink">Seite nicht gefunden</h1>
      <p class="text-xs leading-relaxed text-ink-muted">
        Dieser Link existiert nicht. Prüfe, ob du ihn vollständig kopiert hast.
      </p>
      <a routerLink="/" class="btn-primary btn-lg">Neue Wichtelrunde erstellen</a>
    </section>
  `,
})
export class NotFoundPage {}
