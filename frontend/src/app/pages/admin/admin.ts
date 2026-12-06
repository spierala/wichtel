import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, errorMessage } from '../../core/api.service';
import { budgetLabel, formatDateDE, initials, roundUrl } from '../../core/format';
import type { AdminParticipant, AdminView } from '../../core/models';
import { UiService } from '../../core/ui.service';

const POLL_MS = 20_000;

@Component({
  selector: 'app-admin',
  imports: [FormsModule, RouterLink],
  templateUrl: './admin.html',
})
export class AdminPage {
  private readonly api = inject(ApiService);
  protected readonly ui = inject(UiService);

  /** Aus der Route (`/r/:slug/admin/:adminToken`) */
  readonly slug = input.required<string>();
  readonly adminToken = input.required<string>();

  protected readonly view = signal<AdminView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly busy = signal(false);

  // Ausschluss-Editor
  protected readonly personA = signal('');
  protected readonly personB = signal('');
  protected readonly mutual = signal(true);
  protected readonly preview = signal<{ solvable: boolean; duplicate: boolean } | null>(null);
  private previewSeq = 0;

  protected readonly confirmDraw = signal(false);
  protected readonly confirmRemoveId = signal<string | null>(null);

  protected readonly publicUrl = computed(() => roundUrl(this.slug()));
  protected readonly participants = computed(() => this.view()?.participants ?? []);
  protected readonly drawn = computed(() => this.view()?.round.drawn ?? false);
  protected readonly enoughPeople = computed(
    () => this.participants().length >= (this.view()?.minParticipants ?? 3),
  );
  protected readonly canDraw = computed(() => !this.drawn() && this.enoughPeople() && (this.view()?.solvable ?? false));

  protected readonly formatDate = formatDateDE;
  protected readonly budgetLabel = budgetLabel;
  protected readonly initials = initials;

  constructor() {
    effect(() => {
      const slug = this.slug();
      const token = this.adminToken();
      untracked(() => void this.load(slug, token, true));
    });

    // Live-Vorschau: Wäre die Auslosung mit der gewählten Regel noch möglich?
    effect(() => {
      const a = this.personA();
      const b = this.personB();
      const mutual = this.mutual();
      this.view(); // bei jeder Änderung der Lobby neu prüfen
      untracked(() => void this.updatePreview(a, b, mutual));
    });

    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden' && this.view() && !this.drawn()) {
        void this.load(this.slug(), this.adminToken());
      }
    }, POLL_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private async load(slug: string, token: string, initial = false): Promise<void> {
    try {
      this.apply(await this.api.getAdmin(slug, token));
      this.loadError.set(null);
    } catch (err) {
      if (initial || !this.view()) this.loadError.set(errorMessage(err, 'Die Admin-Lobby konnte nicht geladen werden.'));
    }
  }

  private apply(view: AdminView): void {
    this.view.set(view);
    const ids = view.participants.map((p) => p.id);
    if (!ids.includes(this.personA())) this.personA.set(ids[0] ?? '');
    if (!ids.includes(this.personB()) || this.personB() === this.personA()) {
      this.personB.set(ids.find((id) => id !== this.personA()) ?? '');
    }
  }

  /** Führt eine Admin-Aktion aus und übernimmt die aktualisierte Lobby. */
  private async run(action: () => Promise<AdminView>, success?: string): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try {
      this.apply(await action());
      if (success) this.ui.showToast(success);
      return true;
    } catch (err) {
      this.ui.showError(errorMessage(err));
      await this.load(this.slug(), this.adminToken());
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  protected nameOf(id: string): string {
    return this.participants().find((p) => p.id === id)?.name ?? '?';
  }

  // ---------------------------------------------------- Teilnehmende
  protected removePin(p: AdminParticipant): void {
    void this.run(
      () => this.api.removePin(this.slug(), this.adminToken(), p.id),
      `PIN von ${p.name} entfernt – das Los öffnet sich jetzt ohne PIN.`,
    );
  }

  protected async removeParticipant(p: AdminParticipant): Promise<void> {
    if (this.confirmRemoveId() !== p.id) {
      this.confirmRemoveId.set(p.id);
      return;
    }
    this.confirmRemoveId.set(null);
    await this.run(() => this.api.removeParticipant(this.slug(), this.adminToken(), p.id), `${p.name} wurde entfernt.`);
  }

  // ---------------------------------------------------- Ausschlüsse
  private async updatePreview(a: string, b: string, mutual: boolean): Promise<void> {
    const seq = ++this.previewSeq;
    if (!a || !b || a === b || this.drawn()) {
      this.preview.set(null);
      return;
    }
    try {
      const result = await this.api.checkExclusion(this.slug(), this.adminToken(), {
        giverId: a,
        recipientId: b,
        mutual,
      });
      if (seq === this.previewSeq) this.preview.set(result);
    } catch {
      if (seq === this.previewSeq) this.preview.set(null);
    }
  }

  protected addExclusion(): void {
    const a = this.personA();
    const b = this.personB();
    if (!a || !b || a === b) return this.ui.showError('Bitte wähle zwei verschiedene Personen.');
    void this.run(
      () => this.api.addExclusion(this.slug(), this.adminToken(), { giverId: a, recipientId: b, mutual: this.mutual() }),
      'Ausschluss hinzugefügt',
    );
  }

  protected removeExclusion(id: number): void {
    void this.run(() => this.api.removeExclusion(this.slug(), this.adminToken(), id), 'Ausschluss entfernt');
  }

  // ---------------------------------------------------- Auslosung
  protected async draw(): Promise<void> {
    if (!this.confirmDraw()) {
      this.confirmDraw.set(true);
      return;
    }
    this.confirmDraw.set(false);
    await this.run(() => this.api.draw(this.slug(), this.adminToken()), 'Auslosung abgeschlossen! 🎉');
  }

  // ---------------------------------------------------- Teilen
  protected shareInvite(): void {
    const round = this.view()?.round;
    if (!round) return;
    void this.ui.share({
      title: `Einladung: ${round.title}`,
      text: `🎁 Einladung zum Wichteln „${round.title}“ (Budget: ${budgetLabel(round.budget)}, Bescherung: ${formatDateDE(round.eventDate)}). Trag dich hier ein:`,
      url: this.publicUrl(),
    });
  }

  protected shareDrawAnnouncement(): void {
    const round = this.view()?.round;
    if (!round) return;
    void this.ui.share({
      title: `Ausgelost: ${round.title}`,
      text: `🎲 Es wurde ausgelost! Öffnet denselben Runden-Link wie beim Eintragen, tippt auf euren Namen und deckt euer Los auf:`,
      url: this.publicUrl(),
    });
  }
}
