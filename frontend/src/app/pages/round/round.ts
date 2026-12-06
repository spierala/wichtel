import { Location } from '@angular/common';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, errorBody, errorMessage } from '../../core/api.service';
import { budgetLabel, formatDateDE, roundUrl } from '../../core/format';
import type { MessageChannel, MyDraw, PublicParticipant, PublicRound } from '../../core/models';
import { UiService } from '../../core/ui.service';
import { ChatThread } from './chat-thread';

const POLL_MS = 20_000;

interface JoinConfirmationState {
  slug: string;
  participantId: string;
  pin: string | null;
}

@Component({
  selector: 'app-round',
  imports: [FormsModule, RouterLink, ChatThread],
  templateUrl: './round.html',
})
export class RoundPage {
  private readonly api = inject(ApiService);
  protected readonly ui = inject(UiService);

  /** Aus der Route (`/r/:slug`) */
  readonly slug = input.required<string>();
  readonly participantId = input<string | undefined>();

  private readonly location = inject(Location);
  private readonly router = inject(Router);
  protected readonly round = signal<PublicRound | null>(null);
  protected readonly loadError = signal<string | null>(null);

  // ---------------------------------------------------- Beitritt
  protected readonly name = signal('');
  protected readonly pin = signal('');
  protected readonly wishes = signal('');
  protected readonly nogos = signal('');
  protected readonly joining = signal(false);
  protected readonly joined = signal<PublicParticipant | null>(null);
  protected readonly joinedPin = signal<string | null>(null);

  // ---------------------------------------------------- Los öffnen
  protected readonly selectedId = signal<string | null>(null);
  protected readonly pinAttempt = signal('');
  protected readonly gateError = signal<string | null>(null);
  protected readonly unlocking = signal(false);
  /** Zugangstoken – bewusst nur im Arbeitsspeicher (kein Cookie, kein localStorage). */
  private readonly token = signal<string | null>(null);
  protected readonly myDraw = signal<MyDraw | null>(null);
  protected readonly revealed = signal(false);
  protected readonly sending = signal<MessageChannel | null>(null);

  protected readonly selected = computed(
    () => this.round()?.participants.find((p) => p.id === this.selectedId()) ?? null,
  );
  protected readonly unlocked = computed(() => this.myDraw() !== null);
  protected readonly publicUrl = computed(() => roundUrl(this.slug()));
  protected readonly displayUrl = computed(() => this.publicUrl().replace(/^https?:\/\//, ''));

  protected readonly formatDate = formatDateDE;
  protected readonly budgetLabel = budgetLabel;

  constructor() {
    effect(() => {
      const slug = this.slug();
      const participantId = this.participantId();
      untracked(() => {
        this.resetAll();
        void this.loadRound(slug, true, participantId);
      });
    });

    const timer = setInterval(() => void this.poll(), POLL_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private resetAll(): void {
    this.round.set(null);
    this.loadError.set(null);
    this.joined.set(null);
    this.joinedPin.set(null);
    this.lock();
  }

  private async loadRound(
    slug: string,
    initial = false,
    participantId = this.participantId(),
  ): Promise<void> {
    try {
      const round = await this.api.getRound(slug);
      if (slug !== this.slug() || participantId !== this.participantId()) return;
      const wasDrawn = this.round()?.drawn ?? false;
      this.round.set(round);
      this.loadError.set(null);
      if (round.drawn) {
        this.joined.set(null);
        this.joinedPin.set(null);
        if (participantId) this.clearJoinConfirmationState(slug, participantId);
      } else if (participantId) {
        const participant = round.participants.find((entry) => entry.id === participantId);
        if (participant) {
          this.joined.set(participant);
          const confirmation = this.readJoinConfirmationState(slug, participantId);
          if (confirmation?.pin && !participant.hasPin)
            this.clearJoinConfirmationState(slug, participantId);
          this.joinedPin.set(participant.hasPin ? (confirmation?.pin ?? null) : null);
        } else {
          this.joined.set(null);
          this.joinedPin.set(null);
          this.clearJoinConfirmationState(slug, participantId);
        }
      }
      if (!initial && !wasDrawn && round.drawn)
        this.ui.showToast('Es wurde ausgelost – du kannst jetzt dein Los öffnen!');
      if (this.selectedId() && !round.participants.some((p) => p.id === this.selectedId()))
        this.lock();
    } catch (err) {
      if (slug !== this.slug() || participantId !== this.participantId()) return;
      if (initial || this.round() === null)
        this.loadError.set(errorMessage(err, 'Die Runde konnte nicht geladen werden.'));
    }
  }

  private readJoinConfirmationState(
    slug: string,
    participantId: string,
  ): JoinConfirmationState | null {
    const currentState = this.location.getState();
    if (!currentState || typeof currentState !== 'object') return null;
    const state = currentState as Record<string, unknown>;
    const value = state['joinConfirmation'];
    if (!value || typeof value !== 'object') return null;

    const confirmation = value as Partial<JoinConfirmationState>;
    if (confirmation.slug !== slug || confirmation.participantId !== participantId) return null;
    if (
      confirmation.pin !== null &&
      (typeof confirmation.pin !== 'string' || !/^\d{4}$/.test(confirmation.pin))
    ) {
      this.clearJoinConfirmationState(slug, participantId);
      return null;
    }
    return confirmation as JoinConfirmationState;
  }

  private clearJoinConfirmationState(slug: string, participantId: string): void {
    const currentState = this.location.getState();
    if (!currentState || typeof currentState !== 'object') return;
    const state = currentState as Record<string, unknown>;
    const value = state['joinConfirmation'];
    if (!value || typeof value !== 'object') return;
    const confirmation = value as Partial<JoinConfirmationState>;
    if (confirmation.slug !== slug || confirmation.participantId !== participantId) return;

    const nextState = { ...state };
    delete nextState['joinConfirmation'];
    this.location.replaceState(this.router.url, '', nextState);
  }

  private async poll(): Promise<void> {
    if (document.visibilityState === 'hidden') return;
    const round = this.round();
    if (!round) return;
    if (!round.drawn) await this.loadRound(this.slug());
    else if (this.token()) await this.refreshDraw();
  }

  // ---------------------------------------------------- Beitritt
  protected async join(): Promise<void> {
    if (this.joining()) return;
    const name = this.name().trim();
    const pin = this.pin().trim();
    if (!name) return this.ui.showError('Bitte gib deinen Vornamen ein.');
    if (pin && !/^\d{4}$/.test(pin))
      return this.ui.showError('Die optionale PIN muss aus genau 4 Ziffern bestehen.');

    this.joining.set(true);
    const slug = this.slug();
    try {
      const participant = await this.api.join(slug, {
        name,
        pin,
        wishes: this.wishes().trim(),
        nogos: this.nogos().trim(),
      });
      if (slug !== this.slug()) return;
      this.name.set('');
      this.pin.set('');
      this.wishes.set('');
      this.nogos.set('');
      const navigated = await this.router.navigate(['/r', slug, 'joined', participant.id], {
        state: {
          joinConfirmation: {
            slug,
            participantId: participant.id,
            pin: pin || null,
          } satisfies JoinConfirmationState,
        },
      });
      if (!navigated) {
        this.joined.set(participant);
        this.joinedPin.set(pin || null);
      }
      this.ui.showToast(`${participant.name} ist jetzt dabei!`);
    } catch (err) {
      if (slug !== this.slug()) return;
      this.ui.showError(errorMessage(err));
      await this.loadRound(this.slug());
    } finally {
      this.joining.set(false);
    }
  }

  protected joinAnother(): void {
    this.joined.set(null);
    this.joinedPin.set(null);
    void this.router.navigate(['/r', this.slug()]);
  }

  protected onPinInput(value: string, target: 'pin' | 'pinAttempt'): void {
    this[target].set(value.replace(/\D/g, '').slice(0, 4));
  }

  // ---------------------------------------------------- Los öffnen
  protected select(participant: PublicParticipant): void {
    if (this.selectedId() === participant.id) return;
    this.lock();
    this.selectedId.set(participant.id);
    queueMicrotask(() =>
      document.getElementById('gate')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
    );
  }

  protected lock(): void {
    this.selectedId.set(null);
    this.token.set(null);
    this.myDraw.set(null);
    this.revealed.set(false);
    this.pinAttempt.set('');
    this.gateError.set(null);
  }

  protected async unlock(): Promise<void> {
    const participant = this.selected();
    if (!participant || this.unlocking()) return;
    if (participant.hasPin && !/^\d{4}$/.test(this.pinAttempt())) {
      this.gateError.set('Bitte gib deine 4-stellige PIN ein.');
      return;
    }

    this.unlocking.set(true);
    this.gateError.set(null);
    try {
      const { token } = await this.api.unlock(
        this.slug(),
        participant.id,
        participant.hasPin ? this.pinAttempt() : undefined,
      );
      const draw = await this.api.getMyDraw(this.slug(), token);
      this.token.set(token);
      this.myDraw.set(draw);
      this.pinAttempt.set('');
    } catch (err) {
      const body = errorBody(err);
      let message = errorMessage(err);
      if (typeof body.remainingAttempts === 'number') {
        message += ` (noch ${body.remainingAttempts} Versuch${body.remainingAttempts === 1 ? '' : 'e'})`;
      }
      this.gateError.set(message);
      this.pinAttempt.set('');
      // Falls der Organisator die PIN inzwischen entfernt hat
      await this.loadRound(this.slug());
    } finally {
      this.unlocking.set(false);
    }
  }

  private async refreshDraw(): Promise<void> {
    const token = this.token();
    if (!token) return;
    try {
      this.myDraw.set(await this.api.getMyDraw(this.slug(), token));
    } catch (err) {
      if (errorBody(err).reauth) {
        this.lock();
        this.ui.showError('Deine Sitzung ist abgelaufen – bitte öffne dein Los erneut.');
      }
    }
  }

  protected async send(channel: MessageChannel, text: string): Promise<void> {
    const token = this.token();
    if (!token) return;
    this.sending.set(channel);
    try {
      this.myDraw.set(await this.api.sendMessage(this.slug(), token, channel, text));
      this.ui.showToast('Anonym gesendet');
    } catch (err) {
      this.ui.showError(errorMessage(err));
    } finally {
      this.sending.set(null);
    }
  }

  protected shareRound(): void {
    const round = this.round();
    if (!round) return;
    void this.ui.share({
      title: `Einladung: ${round.title}`,
      text: `🎁 Einladung zum Wichteln „${round.title}“ (Budget: ${budgetLabel(round.budget)}, Bescherung: ${formatDateDE(round.eventDate)}). Trag dich hier ein:`,
      url: this.publicUrl(),
    });
  }
}
