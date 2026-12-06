import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { formatMessageTime } from '../../core/format';
import type { Message } from '../../core/models';

/** Anonymer Nachrichtenverlauf (Wichtel ↔ Wichtelkind). */
@Component({
  selector: 'app-chat-thread',
  imports: [FormsModule],
  template: `
    <div class="space-y-2.5" aria-live="polite">
      @for (m of messages(); track m.id) {
        <div class="flex" [class.justify-end]="m.mine">
          <div
            class="max-w-[85%] space-y-1 rounded-2xl border px-3.5 py-2.5 text-xs leading-relaxed"
            [class]="m.mine ? 'border-pine/15 bg-pine-soft/70 text-ink' : 'border-editorial bg-paper text-ink'"
          >
            <div class="flex items-center justify-between gap-3 text-[10px] font-bold tracking-wider uppercase">
              <span [class.text-pine]="m.mine" [class.text-terra]="!m.mine">{{ m.mine ? myLabel() : otherLabel() }}</span>
              <span class="font-medium text-ink-muted normal-case">{{ time(m.createdAt) }}</span>
            </div>
            <p class="break-words whitespace-pre-line">{{ m.body }}</p>
          </div>
        </div>
      } @empty {
        <p class="rounded-2xl border border-editorial bg-paper p-3 text-xs text-ink-muted">{{ emptyText() }}</p>
      }
    </div>

    <form class="mt-3 flex gap-2" (ngSubmit)="submit()">
      <input
        type="text"
        name="message"
        maxlength="1000"
        class="input flex-1 py-2.5 text-xs"
        [placeholder]="placeholder()"
        [attr.aria-label]="placeholder()"
        [(ngModel)]="draft"
        [disabled]="sending()"
      />
      <button type="submit" class="btn-primary btn-sm shrink-0" [disabled]="sending() || !draft().trim()">Senden</button>
    </form>
  `,
})
export class ChatThread {
  readonly messages = input.required<Message[]>();
  readonly myLabel = input.required<string>();
  readonly otherLabel = input.required<string>();
  readonly placeholder = input('Nachricht schreiben …');
  readonly emptyText = input('Noch keine Nachrichten.');
  readonly sending = input(false);
  readonly send = output<string>();

  protected readonly draft = signal('');
  protected readonly time = formatMessageTime;

  protected submit(): void {
    const text = this.draft().trim();
    if (!text) return;
    this.send.emit(text);
    this.draft.set('');
  }
}
