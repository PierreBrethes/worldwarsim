/**
 * **Un onglet resté ouvert est une édition d'avant.** Chaque fusion redéploie les fonctions puis
 * le front ; l'onglet garde son JavaScript et parle aux nouvelles fonctions avec les arguments et
 * les formes de vue d'avant. Le premier ordre dont la forme a changé revient en
 * `ArgumentValidationError`, que le joueur lit « une erreur imprévue — réessayez », et réessayer
 * ne répare rien : seul un rechargement prend le bon code.
 *
 * `version.json` est écrit par le build (`vite.config.ts`) et servi sans cache (`nginx.conf`,
 * règle des `.json` de la racine). En dev il n'existe pas (le serveur rend la page, qui ne se lit
 * pas en JSON) : rien n'y est jamais périmé.
 */
export const BUILD_ID: string = import.meta.env.VITE_BUILD_ID ?? 'dev';

/** Assez souvent pour qu'une soirée de jeu suive les fusions, assez rarement pour ne rien coûter. */
const CHECK_EVERY_MS = 5 * 60_000;

let stale = false;
const listeners = new Set<() => void>();

/** Ce que sert le serveur aujourd'hui ; `null` quand il ne dit rien de lisible (dev, réseau). */
export async function servedBuild(fetcher: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetcher('/version.json', { cache: 'no-store' });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    const build = (body as { build?: unknown } | null)?.build;
    return typeof build === 'string' ? build : null;
  } catch {
    return null;
  }
}

/** Relit l'édition servie ; une fois périmé, l'onglet le reste jusqu'au rechargement. */
export async function checkEdition(fetcher: typeof fetch = fetch): Promise<boolean> {
  if (stale) return stale;
  const served = await servedBuild(fetcher);
  if (served !== null && served !== BUILD_ID) {
    stale = true;
    for (const listener of listeners) listener();
  }
  return stale;
}

export const isStale = (): boolean => stale;

export function onStale(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const RELOAD_GUARD = 'wws-edition-reload';

/**
 * Recharge, au plus une fois par minute : si le rechargement ne change rien (un cache, un
 * déploiement à moitié fait), boucler masquerait la panne au lieu de la dire.
 */
export function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOAD_GUARD, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/**
 * La veille : au retour sur l'onglet et toutes les cinq minutes. Un onglet caché qui se découvre
 * périmé se recharge aussitôt, personne ne le regarde ; un onglet visible ne se recharge pas sous
 * la main du joueur, il le lui dit (`Root`).
 */
export function watchEdition(): () => void {
  const look = () => {
    void checkEdition().then((isOld) => {
      if (isOld && document.visibilityState === 'hidden') reloadOnce();
    });
  };
  const timer = window.setInterval(look, CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', look);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', look);
  };
}
