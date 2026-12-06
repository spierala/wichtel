import crypto from 'node:crypto';

/**
 * Wichtel-Zuordnung als Derangement mit Ausschlüssen:
 * Jede Person zieht genau eine andere Person, niemand zieht sich selbst,
 * niemand zieht eine ausgeschlossene Person und jede Person wird genau einmal gezogen.
 *
 * Verfahren: zufälliges Backtracking (MRV-Heuristik) mit exakter Vorwärtsprüfung über ein
 * bipartites Matching (Kuhn). Nicht mehr lösbare Äste werden sofort verworfen – die Suche
 * bleibt auch bei vielen Regeln schnell und findet garantiert eine Lösung, wenn es eine gibt.
 */

export interface DrawExclusion {
  giverId: number;
  recipientId: number;
  mutual: boolean;
}

type Allowed = boolean[][];

function buildAllowed(ids: number[], exclusions: DrawExclusion[]): Allowed {
  const index = new Map(ids.map((id, i) => [id, i]));
  const allowed: Allowed = ids.map((_, i) => ids.map((__, j) => i !== j));
  for (const ex of exclusions) {
    const g = index.get(ex.giverId);
    const r = index.get(ex.recipientId);
    if (g === undefined || r === undefined) continue;
    allowed[g][r] = false;
    if (ex.mutual) allowed[r][g] = false;
  }
  return allowed;
}

/** Können die freien Giver perfekt auf die noch freien Empfänger verteilt werden? */
function hasPerfectMatching(allowed: Allowed, freeGivers: number[], taken: boolean[]): boolean {
  const n = allowed.length;
  const matchOfRecipient = new Array<number>(n).fill(-1);

  const tryAssign = (giver: number, seen: boolean[]): boolean => {
    for (let r = 0; r < n; r++) {
      if (!allowed[giver][r] || taken[r] || seen[r]) continue;
      seen[r] = true;
      if (matchOfRecipient[r] === -1 || tryAssign(matchOfRecipient[r], seen)) {
        matchOfRecipient[r] = giver;
        return true;
      }
    }
    return false;
  };

  for (const giver of freeGivers) {
    if (!tryAssign(giver, new Array<boolean>(n).fill(false))) return false;
  }
  return true;
}

function shuffle<T>(items: T[]): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function isSolvable(ids: number[], exclusions: DrawExclusion[]): boolean {
  if (ids.length < 2) return false;
  const allowed = buildAllowed(ids, exclusions);
  return hasPerfectMatching(
    allowed,
    ids.map((_, i) => i),
    new Array<boolean>(ids.length).fill(false),
  );
}

/** Liefert eine zufällige gültige Zuordnung giverId -> recipientId oder `null`. */
export function drawAssignments(ids: number[], exclusions: DrawExclusion[]): Map<number, number> | null {
  const n = ids.length;
  if (n < 2) return null;
  const allowed = buildAllowed(ids, exclusions);
  const assignment = new Array<number>(n).fill(-1);
  const taken = new Array<boolean>(n).fill(false);

  const openGivers = (): number[] => assignment.flatMap((r, g) => (r === -1 ? [g] : []));

  if (!hasPerfectMatching(allowed, openGivers(), taken)) return null;

  const backtrack = (): boolean => {
    const open = openGivers();
    if (open.length === 0) return true;

    // MRV: Person mit den wenigsten verbleibenden Optionen zuerst (Gleichstand zufällig)
    let best = -1;
    let bestCount = Infinity;
    for (const g of shuffle(open)) {
      let count = 0;
      for (let r = 0; r < n; r++) if (allowed[g][r] && !taken[r]) count++;
      if (count < bestCount) {
        best = g;
        bestCount = count;
      }
    }
    if (bestCount === 0) return false;

    const candidates = shuffle(
      Array.from({ length: n }, (_, r) => r).filter((r) => allowed[best][r] && !taken[r]),
    );

    for (const r of candidates) {
      assignment[best] = r;
      taken[r] = true;
      const rest = open.filter((g) => g !== best);
      if (hasPerfectMatching(allowed, rest, taken) && backtrack()) return true;
      assignment[best] = -1;
      taken[r] = false;
    }
    return false;
  };

  if (!backtrack()) return null;
  return new Map(assignment.map((r, g) => [ids[g], ids[r]]));
}
