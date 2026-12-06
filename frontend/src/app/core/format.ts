/** ISO-Datum (YYYY-MM-DD) -> TT.MM.JJJJ */
export function formatDateDE(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso ?? '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

/** Uhrzeit (bzw. Datum + Uhrzeit) einer Nachricht */
export function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function initials(name: string): string {
  return name.trim().slice(0, 2).toUpperCase();
}

export function roundUrl(slug: string): string {
  return `${location.origin}/r/${slug}`;
}

export function adminUrl(slug: string, adminToken: string): string {
  return `${location.origin}/r/${slug}/admin/${adminToken}`;
}

export function budgetLabel(budget: string): string {
  return budget.trim() || 'Kein festes Budget';
}
