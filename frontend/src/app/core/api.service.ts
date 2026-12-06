import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  AdminView,
  CreatedRound,
  MessageChannel,
  MyDraw,
  PublicParticipant,
  PublicRound,
} from './models';

export interface ApiErrorBody {
  error?: string;
  remainingAttempts?: number;
  lockedUntil?: string;
  pinRequired?: boolean;
  reauth?: boolean;
}

/** Fehlertext für die Oberfläche aus einer HTTP-Antwort ableiten. */
export function errorMessage(err: unknown, fallback = 'Etwas ist schiefgelaufen. Bitte versuche es erneut.'): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Keine Verbindung zum Server. Bitte prüfe deine Internetverbindung.';
    const body = err.error as ApiErrorBody | null;
    if (body && typeof body === 'object' && body.error) return body.error;
  }
  return fallback;
}

export function errorBody(err: unknown): ApiErrorBody {
  return err instanceof HttpErrorResponse && err.error && typeof err.error === 'object'
    ? (err.error as ApiErrorBody)
    : {};
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  // ------------------------------------------------------------ öffentlich
  createRound(body: { title: string; budget: string; eventDate: string; organizerName: string }) {
    return firstValueFrom(this.http.post<CreatedRound>('/api/rounds', body));
  }

  getRound(slug: string) {
    return firstValueFrom(this.http.get<PublicRound>(`/api/rounds/${enc(slug)}`));
  }

  join(slug: string, body: { name: string; pin: string; wishes: string; nogos: string }) {
    return firstValueFrom(this.http.post<PublicParticipant>(`/api/rounds/${enc(slug)}/participants`, body));
  }

  unlock(slug: string, participantId: string, pin?: string) {
    return firstValueFrom(
      this.http.post<{ token: string }>(
        `/api/rounds/${enc(slug)}/participants/${enc(participantId)}/unlock`,
        pin ? { pin } : {},
      ),
    );
  }

  getMyDraw(slug: string, token: string) {
    return firstValueFrom(this.http.get<MyDraw>(`/api/rounds/${enc(slug)}/me`, { headers: bearer(token) }));
  }

  sendMessage(slug: string, token: string, channel: MessageChannel, body: string) {
    return firstValueFrom(
      this.http.post<MyDraw>(`/api/rounds/${enc(slug)}/me/messages`, { channel, body }, { headers: bearer(token) }),
    );
  }

  // ------------------------------------------------------------ Admin
  getAdmin(slug: string, token: string) {
    return firstValueFrom(this.http.get<AdminView>(adminUrl(slug), { headers: admin(token) }));
  }

  removeParticipant(slug: string, token: string, participantId: string) {
    return firstValueFrom(
      this.http.delete<AdminView>(`${adminUrl(slug)}/participants/${enc(participantId)}`, { headers: admin(token) }),
    );
  }

  removePin(slug: string, token: string, participantId: string) {
    return firstValueFrom(
      this.http.delete<AdminView>(`${adminUrl(slug)}/participants/${enc(participantId)}/pin`, {
        headers: admin(token),
      }),
    );
  }

  checkExclusion(slug: string, token: string, body: { giverId: string; recipientId: string; mutual: boolean }) {
    return firstValueFrom(
      this.http.post<{ solvable: boolean; duplicate: boolean }>(`${adminUrl(slug)}/exclusions/check`, body, {
        headers: admin(token),
      }),
    );
  }

  addExclusion(slug: string, token: string, body: { giverId: string; recipientId: string; mutual: boolean }) {
    return firstValueFrom(this.http.post<AdminView>(`${adminUrl(slug)}/exclusions`, body, { headers: admin(token) }));
  }

  removeExclusion(slug: string, token: string, exclusionId: number) {
    return firstValueFrom(
      this.http.delete<AdminView>(`${adminUrl(slug)}/exclusions/${exclusionId}`, { headers: admin(token) }),
    );
  }

  draw(slug: string, token: string) {
    return firstValueFrom(this.http.post<AdminView>(`${adminUrl(slug)}/draw`, {}, { headers: admin(token) }));
  }
}

const enc = encodeURIComponent;
const adminUrl = (slug: string) => `/api/admin/${enc(slug)}`;
const bearer = (token: string) => new HttpHeaders({ Authorization: `Bearer ${token}` });
const admin = (token: string) => new HttpHeaders({ 'X-Admin-Token': token });
