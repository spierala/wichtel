import { Component, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { UiService } from './core/ui.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  template: `
    <div class="flex min-h-screen flex-col">
      <header class="sticky top-0 z-30 border-b border-editorial bg-paper/90 backdrop-blur-md">
        <div class="mx-auto flex max-w-lg items-center justify-between gap-2 px-4 py-3">
          <a routerLink="/" class="flex items-center gap-2" aria-label="Zur Startseite">
            <span class="flex h-7 w-7 items-center justify-center rounded-xl bg-pine text-sm text-white shadow-xs">🎁</span>
            <span class="font-serif text-base font-bold tracking-tight text-ink">WichtelApp</span>
          </a>
          <span class="rounded-full bg-sand px-2 py-0.5 text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
            Werbefrei · ohne Konto
          </span>
        </div>
      </header>

      <main class="mx-auto w-full max-w-lg flex-1 px-4 py-6 pb-20">
        <router-outlet />
      </main>

      <footer class="mx-auto w-full max-w-lg px-4 pb-8 text-center text-[11px] leading-relaxed text-ink-muted">
        Keine Cookies, kein Tracking, keine E-Mail-Adresse. Runden werden 14 Tage nach der Bescherung automatisch gelöscht.
      </footer>
    </div>

    <!-- Toast -->
    @if (ui.toast(); as toast) {
      <div
        role="status"
        aria-live="polite"
        class="fixed bottom-5 left-1/2 z-50 max-w-[92vw] -translate-x-1/2 animate-fade-up rounded-2xl px-4 py-3 text-xs font-semibold text-white shadow-xl"
        [class.bg-ink]="!toast.isError"
        [class.bg-terra]="toast.isError"
      >
        {{ toast.message }}
      </div>
    }

    <!-- Share-Fallback (Desktop ohne navigator.share) -->
    @if (ui.shareFallback(); as share) {
      <div
        class="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-4 backdrop-blur-xs sm:items-center"
        (click)="ui.closeShareFallback()"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-title"
          class="w-full max-w-md animate-fade-up space-y-4 rounded-3xl border border-editorial bg-surface p-5 shadow-2xl sm:p-6"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 id="share-title" class="font-serif text-lg font-bold text-ink">{{ share.title }}</h3>
              <p class="mt-0.5 text-xs text-ink-muted">{{ share.subtitle }}</p>
            </div>
            <button
              type="button"
              (click)="ui.closeShareFallback()"
              aria-label="Schließen"
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper text-sm font-bold text-ink-muted hover:bg-sand"
            >
              ✕
            </button>
          </div>
          <textarea
            readonly
            rows="4"
            [value]="share.text"
            class="w-full resize-none rounded-2xl border border-editorial bg-paper p-3.5 text-xs font-medium text-ink select-all"
          ></textarea>
          <div class="grid grid-cols-2 gap-2.5">
            <button type="button" class="btn-primary btn-sm" (click)="copyAndClose(share.text)">Text & Link kopieren</button>
            <button type="button" class="btn-soft btn-sm" (click)="ui.closeShareFallback()">Schließen</button>
          </div>
        </div>
      </div>
    }
  `,
  host: {
    '(document:keydown.escape)': 'ui.closeShareFallback()',
  },
})
export class App {
  protected readonly ui = inject(UiService);

  protected async copyAndClose(text: string): Promise<void> {
    if (await this.ui.copy(text)) this.ui.closeShareFallback();
  }
}
