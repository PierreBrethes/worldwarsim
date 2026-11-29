import { api } from '../../convex/_generated/api';
import { BUILD_ID, checkEdition } from '@/data/edition';
import { readSession } from '@/data/session';

/** Une page qui échoue en boucle se tait après vingt rapports : la cause est déjà dans la table. */
const REPORTS_PER_PAGE = 20;
let sent = 0;
let lastMessage: string | null = null;

/** `[CONVEX M(constructions:start)] …` : le client Convex préfixe ainsi l'échec d'une fonction. */
export function functionOf(message: string): string | undefined {
  return /^\[CONVEX [QMA?]\(([^)]+)\)\]/.exec(message)?.[1];
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message || error.name : String(error);

/**
 * **Garder la cause d'un « réessayez »** (`convex/incidents.ts`). Le joueur lit une phrase
 * générique ; le serveur garde le message de Convex, la fonction en échec et l'édition de
 * l'onglet, de quoi distinguer un onglet d'avant un déploiement d'un vrai défaut. Rien ne part
 * sans session ni sans backend, et un rapport perdu ne se dit pas.
 */
export function reportIncident(error: unknown): void {
  const token = readSession();
  if (token === null || sent >= REPORTS_PER_PAGE) return;
  const message = messageOf(error);
  if (message === lastMessage) return;
  lastMessage = message;
  sent += 1;
  const fn = functionOf(message);
  // Importé à l'appel : `errors.ts` part dans toutes les pages et tous leurs tests, le client
  // Convex n'a rien à y faire tant que rien n'a échoué.
  void Promise.all([import('@/data/convexClient'), checkEdition()])
    .then(([{ convexClient }, stale]) =>
      convexClient?.mutation(api.incidents.report, {
        token,
        build: BUILD_ID,
        stale,
        ...(fn !== undefined && { fn }),
        path: window.location.pathname,
        message,
      }),
    )
    .catch(() => undefined);
}
