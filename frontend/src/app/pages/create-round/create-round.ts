import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api.service';
import { todayIso } from '../../core/format';
import { UiService } from '../../core/ui.service';

const BUDGET_PRESETS = ['10', '15', '20', '30', '50'] as const;

@Component({
  selector: 'app-create-round',
  imports: [FormsModule],
  templateUrl: './create-round.html',
})
export class CreateRoundPage {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  protected readonly ui = inject(UiService);

  protected readonly budgetPresets = BUDGET_PRESETS;
  protected readonly minDate = todayIso();

  protected readonly title = signal('');
  protected readonly budgetChoice = signal<string>('20');
  protected readonly customBudget = signal('');
  protected readonly eventDate = signal(defaultEventDate());
  protected readonly organizerName = signal('');

  protected readonly submitting = signal(false);

  protected readonly budget = computed(() =>
    this.budgetChoice() === 'custom' ? this.customBudget().trim() : `${this.budgetChoice()} €`,
  );

  protected async create(): Promise<void> {
    if (this.submitting()) return;
    if (!this.title().trim()) return this.ui.showError('Bitte gib einen Namen für die Runde ein.');
    if (!this.eventDate()) return this.ui.showError('Bitte wähle das Datum der Bescherung.');

    this.submitting.set(true);
    try {
      const { slug, adminToken } = await this.api.createRound({
        title: this.title().trim(),
        budget: this.budget(),
        eventDate: this.eventDate(),
        organizerName: this.organizerName().trim(),
      });
      this.ui.showToast('Runde erstellt – sichere jetzt deinen Admin-Link!');
      await this.router.navigate(['/r', slug, 'admin', adminToken, 'links']);
    } catch (err) {
      this.ui.showError(errorMessage(err));
    } finally {
      this.submitting.set(false);
    }
  }
}

function defaultEventDate(): string {
  const now = new Date();
  const year =
    now.getMonth() === 11 && now.getDate() > 24 ? now.getFullYear() + 1 : now.getFullYear();
  return `${year}-12-24`;
}
