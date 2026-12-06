import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api.service';
import { adminUrl, budgetLabel, formatDateDE, roundUrl } from '../../core/format';
import type { AdminView } from '../../core/models';
import { UiService } from '../../core/ui.service';

@Component({
  selector: 'app-links',
  imports: [RouterLink],
  templateUrl: './links.html',
})
export class LinksPage {
  private readonly api = inject(ApiService);
  protected readonly ui = inject(UiService);

  readonly slug = input.required<string>();
  readonly adminToken = input.required<string>();

  protected readonly adminView = signal<AdminView | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);

  protected readonly publicUrl = computed(() => roundUrl(this.slug()));
  protected readonly secretAdminUrl = computed(() => adminUrl(this.slug(), this.adminToken()));
  protected readonly roundPath = computed(() => ['/r', this.slug()]);
  protected readonly adminPath = computed(() => ['/r', this.slug(), 'admin', this.adminToken()]);

  protected readonly budgetLabel = budgetLabel;

  constructor() {
    effect(() => {
      const slug = this.slug();
      const token = this.adminToken();
      untracked(() => {
        this.adminView.set(null);
        this.loadError.set(null);
        this.loading.set(true);
        void this.load(slug, token);
      });
    });
  }

  private async load(slug: string, token: string): Promise<void> {
    try {
      const adminView = await this.api.getAdmin(slug, token);
      if (slug !== this.slug() || token !== this.adminToken()) return;
      this.adminView.set(adminView);
    } catch (err) {
      if (slug !== this.slug() || token !== this.adminToken()) return;
      this.loadError.set(errorMessage(err, 'Die Links konnten nicht geladen werden.'));
    } finally {
      if (slug === this.slug() && token === this.adminToken()) this.loading.set(false);
    }
  }

  protected shareInvite(): void {
    const round = this.adminView()?.round;
    if (!round) return;
    void this.ui.share({
      title: `Einladung: ${round.title}`,
      text: `🎁 Einladung zum Wichteln „${round.title}“ (Budget: ${budgetLabel(round.budget)}, Bescherung: ${formatDateDE(round.eventDate)}). Trag dich hier ein:`,
      url: this.publicUrl(),
    });
  }

  protected shareAdmin(): void {
    const round = this.adminView()?.round;
    if (!round) return;
    void this.ui.share({
      title: `Admin-Link: ${round.title}`,
      text: `🔐 Mein geheimer Admin-Link für die Wichtelrunde „${round.title}“ – nicht weitergeben!`,
      url: this.secretAdminUrl(),
      subtitle: 'Speichere diesen Link z. B. in deinen Notizen. Nicht in die Gruppe posten!',
    });
  }
}
