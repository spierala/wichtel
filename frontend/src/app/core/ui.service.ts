import { Injectable, signal } from '@angular/core';

export interface Toast {
  message: string;
  isError: boolean;
}

export interface ShareFallback {
  title: string;
  subtitle: string;
  text: string;
}

/**
 * Toasts, Zwischenablage und messenger-neutrales Teilen
 * (`navigator.share` mit Fallback-Dialog zum Kopieren).
 */
@Injectable({ providedIn: 'root' })
export class UiService {
  readonly toast = signal<Toast | null>(null);
  readonly shareFallback = signal<ShareFallback | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  showToast(message: string, isError = false): void {
    this.toast.set({ message, isError });
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 3200);
  }

  showError(message: string): void {
    this.showToast(message, true);
  }

  async copy(text: string, successMessage = 'In die Zwischenablage kopiert'): Promise<boolean> {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) ok = legacyCopy(text);
    if (ok) this.showToast(successMessage);
    else this.showError('Kopieren nicht möglich – bitte markiere den Text manuell.');
    return ok;
  }

  async share(options: { title: string; text: string; url?: string; subtitle?: string }): Promise<void> {
    const { title, text, url } = options;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(url ? { title, text, url } : { title, text });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // sonst: Fallback-Dialog
      }
    }
    this.shareFallback.set({
      title,
      subtitle:
        options.subtitle ?? 'Kopiere den Text und füge ihn in einem beliebigen Chat oder per E-Mail ein:',
      text: url ? `${text}\n${url}` : text,
    });
  }

  closeShareFallback(): void {
    this.shareFallback.set(null);
  }
}

function legacyCopy(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}
