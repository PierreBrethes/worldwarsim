import {
  Navigate,
  Outlet,
  createRootRoute,
  rootRouteId,
  useRouterState,
  type RouterState,
} from '@tanstack/react-router';
import { useQueries } from 'convex/react';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { api } from '../../convex/_generated/api';
import { fr } from '@/i18n/fr';
import { onDesk } from '@/domain/desk';
import { Desk } from '@/shell/Desk';
import { EntranceVeil } from '@/shell/EntranceVeil';
import { ErrorScreen } from '@/shell/ErrorScreen';
import { convexClient } from '@/data/convexClient';
import { errorMessage, notifyUnexpected } from '@/data/errors';
import { onStale, watchEdition } from '@/data/edition';
import { useMapMotion } from '@/data/mapMotion';
import { useSession } from '@/data/session';
import { Notifications, notify } from '@/shell/notifications';

export const Route = createRootRoute({
  component: Root,
  errorComponent: ({ error, reset }) => <ErrorScreen error={error} reset={reset} />,
});

/** **Les feuilles qui s'ouvrent sans compte** : la une (`/`), qui mène aux deux suivantes, la
 *  connexion et l'invitation (`/rejoindre/CODE`), qui donnent un compte, puis place — et les
 *  crédits, que les licences veulent lisibles de tous, y compris de qui n'a pas de compte. Une
 *  seule condition, ici — une seconde garde dans une page serait la prochaine à être oubliée. */
export const opensWithoutAccount = (pathname: string): boolean =>
  pathname === '/' ||
  pathname === '/connexion' ||
  pathname === '/credits' ||
  pathname.startsWith('/rejoindre/');

/**
 * **The page on screen, which is not the address asked for** (#759). The router keeps the page
 * being left on screen while the next one loads, and the address changes at the click: a door
 * decided on the address changed under the page still shown and remounted it — nothing for a
 * moment, then the page just left again — or opened over a guarded page on its way out. The
 * door and the desk follow what is rendered.
 *
 * An address no route answers renders the root alone: there the address asked for is all there
 * is to read, and the door keeps the not-found page as it did.
 */
const shownPathname = (state: RouterState): string => {
  const leaf = state.matches[state.matches.length - 1];
  return leaf === undefined || leaf.routeId === rootRouteId
    ? state.location.pathname
    : leaf.pathname;
};

function Root() {
  // The last-row net: an orphan promise (mutation without `.catch`, timer…) becomes a
  // dismissible dispatch instead of silence. Render errors, in turn, climb to the routes'
  // `errorComponent`.
  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      event.preventDefault();
      const said = errorMessage(event.reason);
      if (said === null) notifyUnexpected(event.reason);
      else notify(said);
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, []);

  // Une fusion redéploie pendant qu'on joue : l'onglet se sait périmé et le dit, avant que son
  // premier ordre ne revienne en « erreur imprévue » (`src/data/edition.ts`).
  useEffect(() => {
    const stopWatching = watchEdition();
    const stopListening = onStale(() => notify(fr.edition.stale));
    return () => {
      stopWatching();
      stopListening();
    };
  }, []);

  /** **Le réglage d'animations vaut pour tout le jeu**, hors-saison compris : posé sur la racine,
   *  il est la seule porte du mouvement en CSS — `prefers-reduced-motion` n'y entre que par
   *  « auto ». Portails et étiquettes le lisent comme le reste ; avant la première image, sans quoi les
   *  entrées du premier rendu échappaient au réglage. */
  const motion = useMapMotion();
  useLayoutEffect(() => {
    document.documentElement.dataset.motion = motion;
  }, [motion]);

  const pathname = useRouterState({ select: shownPathname });
  /** Sans backend, personne ne garde rien : l'accueil dit déjà ce qui manque. */
  const open = !convexClient || opensWithoutAccount(pathname);

  return (
    <>
      {onDesk(pathname) && <Desk />}
      {open ? <Outlet /> : <SignedIn />}
      <EntranceVeil />
      <Notifications />
    </>
  );
}

/**
 * **La porte du jeu est le compte** (ADR 0022), et elle est ici plutôt que dans chaque écran :
 * une surface qui aurait oublié la garde aurait servi un plateau vide à un inconnu, et la
 * prochaine surface l'aurait oubliée aussi.
 *
 * Elle ne lit pas le `localStorage` seul : un jeton révoqué (déconnexion ailleurs, mot de passe
 * réinitialisé) y survit très bien. C'est le serveur qui dit si la session vaut encore quelque
 * chose, et `null` de sa part est la réponse, jamais une erreur.
 */
export function SignedIn() {
  const token = useSession();
  const me = useAccount(token);
  /** `replace` : une garde qui empilerait son renvoi rendrait le retour du navigateur à la
   *  feuille gardée, qui renverrait encore — on ne sortirait plus de la connexion. */
  if (token === null || me === null) return <Navigate to="/connexion" replace />;
  /** Le temps d'un aller-retour, rien : un écran de chargement entre deux feuilles du même
   *  journal se verrait comme un clignotement. */
  if (me === undefined) return null;
  return <Outlet />;
}

type Account = { readonly nickname: string };

/**
 * **Une panne de la porte ne ferme pas la maison.** `useQuery` relance ce que le serveur refuse,
 * et une erreur levée ici — un délai dépassé, le temps d'un déploiement — remontait à
 * l'`errorComponent` de la racine : le plateau était démonté sous les pieds du joueur pour une
 * requête qui ne dit qu'un pseudo. `useQueries` rend l'erreur au lieu de la lever, et la
 * dernière réponse connue tient la porte ouverte en attendant la suivante.
 *
 * **Seul un `null` explicite déconnecte** : c'est le serveur qui dit que la session ne vaut plus
 * rien, et c'est la seule chose qu'une panne ne peut pas dire à sa place.
 *
 * L'erreur n'est tolérée que **par-dessus une réponse** : sans rien de connu, il n'y a pas de
 * porte à tenir ouverte, et l'avaler donnerait une page blanche sans issue. Elle est relevée,
 * l'`errorComponent` de la racine la montre, et « réessayer » est une sortie.
 *
 * **Et l'objet de requêtes est mémoïsé, sinon la porte tourne à vide.** `useQueries` compare le
 * sien par **identité** (`useQueriesHelper`, `node_modules/convex/dist/esm/react/use_queries.js`)
 * et en tire l'abonnement qu'il tend à `useSubscription` ; un littéral neuf à chaque rendu donne
 * un abonnement neuf, que `useSubscription` traduit en `setState` **pendant le rendu**, lequel
 * refait un littéral. C'est la boucle — React #301, sur toutes les pages, le 13/09. `useQuery` ne
 * l'a jamais eue parce qu'il mémoïse le sien sur les arguments sérialisés ; ici il n'y a pas de
 * `useQuery` à qui déléguer, parce que c'est précisément sa levée d'erreur qu'on refuse.
 */
function useAccount(token: string | null): Account | null | undefined {
  const queries = useMemo(
    () => (token === null ? {} : { me: { query: api.accounts.me, args: { token } } }),
    [token],
  );
  const answers = useQueries(queries);
  const answer = answers.me as Account | null | undefined | Error;
  const known = useRef<Account | null | undefined>(undefined);
  if (!(answer instanceof Error)) {
    known.current = answer;
    return answer;
  }
  if (known.current === undefined) throw answer;
  return known.current;
}
