import { ConvexError } from 'convex/values';
import type { ErrorCode } from '../../convex/errors';
import { fr } from '@/i18n/fr';
import { notify } from '@/shell/notifications';
import { checkEdition, reloadOnce } from '@/data/edition';
import { reportIncident } from '@/data/incidents';

/**
 * The server only speaks in codes (see `convex/errors.ts`); `fr.errors` turns each code into
 * a French sentence. A code without an entry is a bug — it goes out as a generic notification
 * rather than a blank screen, and the console keeps the detail.
 */
export function errorCode(error: unknown): ErrorCode | null {
  if (!(error instanceof ConvexError)) return null;
  const data: unknown = error.data;
  if (typeof data !== 'object' || data === null) return null;
  const code = (data as { code?: unknown }).code;
  return typeof code === 'string' && code in fr.errors ? (code as ErrorCode) : null;
}

/** The French sentence of an expected error; `null` when it was not foreseen. */
export function errorMessage(error: unknown): string | null {
  const code = errorCode(error);
  if (code === null) return null;
  return fr.errors[code]((error as ConvexError<never>).data as Record<string, unknown>);
}

/**
 * **Ce que dit un échec imprévu**, et ce qu'il laisse : la console et la table des incidents
 * gardent la cause (`src/data/incidents.ts`), le joueur lit une phrase.
 */
export function unexpected(error: unknown): string {
  console.error(error);
  reportIncident(error);
  return fr.unexpectedError;
}

/**
 * **Un onglet d'avant un déploiement ne se répare pas en réessayant** (`src/data/edition.ts`) :
 * l'échec imprévu d'un onglet périmé recharge la page plutôt que d'inviter à recommencer.
 */
export function notifyUnexpected(error: unknown): void {
  const said = unexpected(error);
  void checkEdition().then((stale) => {
    if (stale) {
      notify(fr.edition.reloading, 'info');
      window.setTimeout(() => reloadOnce() || notify(said), 1_200);
    } else notify(said);
  });
}

/**
 * The standard handling of a failed mutation: an expected error shows where the player acts,
 * an unexpected one goes out as a notification — never a silent screen.
 */
export function handleError(error: unknown, inline: (message: string) => void): void {
  const message = errorMessage(error);
  if (message !== null) {
    inline(message);
    return;
  }
  notifyUnexpected(error);
}
