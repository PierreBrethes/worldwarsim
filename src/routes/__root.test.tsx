// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { ConvexProvider } from 'convex/react';
import type { ConvexReactClient, Watch } from 'convex/react';
import { useEffect } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { dismissEntrance } from '@/data/entrance';
import { forgetSession, keepSession } from '@/data/session';
import { Route, SignedIn, opensWithoutAccount } from './__root';

/** A backend is configured: without one the root keeps no door at all. */
vi.mock('@/data/convexClient', () => ({ convexClient: {} }));
/** jsdom evaluates no media query, and the root reads one for the animations setting. */
vi.stubGlobal('matchMedia', (query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
}));
/** Nor does it scroll: the router restores the scroll at each page, and jsdom says so each time. */
vi.stubGlobal('scrollTo', () => {});

/**
 * **La garde de la porte ne doit pas tourner à vide** (ADR 0022). `SignedIn` monte à chaque
 * feuille du jeu, et la boucle de rendu qu'elle a portée le 13/09 — React #301, toutes pages
 * confondues — ne venait pas d'une règle mais d'une **identité** : `useQueries` compare son objet
 * de requêtes par référence, et un littéral neuf à chaque rendu le fait poser un `setState`
 * pendant le rendu, qui refait un littéral.
 *
 * C'est le test qui manquait au miroir, et il ne regarde pas ce que la porte affiche — `null` le
 * temps d'un aller-retour, ce qui est déjà écrit ailleurs. Il compte les **rendus**, parce que
 * c'est la seule chose que la panne disait et que rien ne mesurait.
 */

/** Un client dont la requête ne répond jamais : c'est l'état où la boucle se déclenchait, le
 *  temps de l'aller-retour, et le seul qui se monte sans routeur — la porte y rend `null` au
 *  lieu de sortir un `Outlet` ou un `Navigate`. */
const pendingClient = (): ConvexReactClient => {
  const watch: Watch<unknown> = {
    localQueryResult: () => undefined,
    onUpdate: () => () => {},
    journal: () => undefined,
  };
  return { watchQuery: () => watch } as unknown as ConvexReactClient;
};

/** Assez large pour tolérer un rendu de plus que React ferait légitimement, assez serré pour
 *  tomber sur une boucle : React s'arrête à vingt-cinq rendus imbriqués, et #301 est ce mur. */
const RENDER_CEILING = 5;

const counting = (renders: { count: number }) => () => {
  renders.count += 1;
  return <SignedIn />;
};

afterEach(() => {
  cleanup();
  forgetSession();
  dismissEntrance();
});

it('ne rend la porte qu’un nombre borné de fois, session en main', () => {
  keepSession('un-jeton');
  const renders = { count: 0 };
  const Counted = counting(renders);

  render(
    <ConvexProvider client={pendingClient()}>
      <Counted />
    </ConvexProvider>,
  );

  expect(renders.count).toBeLessThanOrEqual(RENDER_CEILING);
});

/**
 * **Le renvoi de la garde remplace, il n'empile pas.** Empilé, le retour du navigateur rendait
 * la feuille gardée, qui renvoyait encore : on ne remontait jamais plus haut que la connexion.
 */
it('renvoie à la connexion sans laisser la feuille gardée dans l’historique', async () => {
  const root = createRootRoute();
  const page = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    routeTree: root.addChildren([
      page('/', () => null),
      page('/accueil', () => <SignedIn />),
      page('/connexion', () => null),
    ]),
    history: createMemoryHistory({ initialEntries: ['/', '/accueil'] }),
  });
  render(
    <ConvexProvider client={pendingClient()}>
      <RouterProvider router={router} />
    </ConvexProvider>,
  );
  await waitFor(() => expect(router.state.location.pathname).toBe('/connexion'));

  act(() => router.history.back());

  await waitFor(() => expect(router.state.location.pathname).toBe('/'));
});

/**
 * **Trois feuilles s'ouvrent sans compte** : la une (`/`), qui mène aux deux autres,
 * `/connexion`, qui en donne un, et `/rejoindre/CODE`, qui en donne un *et* une place. Tout le
 * reste reste derrière la porte — une seule condition, pas une seconde garde.
 */
it('ouvre la une, la connexion et les invitations, et rien d’autre, sans compte', () => {
  expect(opensWithoutAccount('/')).toBe(true);
  expect(opensWithoutAccount('/connexion')).toBe(true);
  expect(opensWithoutAccount('/credits')).toBe(true);
  expect(opensWithoutAccount('/rejoindre/K7Q2PX')).toBe(true);

  for (const closed of [
    '/accueil',
    '/salon',
    '/plateau',
    '/rejoindre',
    '/connexion/autre',
    '/credits/autre',
  ]) {
    expect(opensWithoutAccount(closed), closed).toBe(false);
  }
});

/**
 * **The door reads the page on screen, not the address asked for** (#759). The router keeps the
 * page being left on screen while the next one loads; a door decided on the address asked for
 * changed under that page at the click, and remounted it: nothing, then the page just left again.
 */

/** A client whose account query says what it is told to, and tells its listeners. */
function accountClient(first: unknown) {
  let me = first;
  const listeners = new Set<() => void>();
  const watch: Watch<unknown> = {
    localQueryResult: () => me,
    onUpdate: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    journal: () => undefined,
  };
  return {
    client: { watchQuery: () => watch } as unknown as ConvexReactClient,
    say: (next: unknown) => {
      me = next;
      for (const listener of listeners) listener();
    },
  };
}

/** A page that counts its mounts: a remount is what the player saw as a blink. */
const counted = (label: string, mounts: { count: number }) =>
  function Page() {
    useEffect(() => {
      mounts.count += 1;
    }, []);
    return <p>{label}</p>;
  };

type Page = { component: () => React.ReactNode; loader?: () => Promise<void> };

/** The real root over witness pages. */
function mountRoot(pages: Record<string, Page>, at: string, client: ConvexReactClient) {
  const router = createRouter({
    routeTree: Route.addChildren(
      Object.entries(pages).map(([path, page]) =>
        createRoute({ getParentRoute: () => Route, path, ...page }),
      ),
    ),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  const view = render(
    <ConvexProvider client={client}>
      <RouterProvider router={router} />
    </ConvexProvider>,
  );
  return { router, ...view };
}

/** A next page whose code or data is still on its way. */
function slowPage(label: string): Page & { arrive: () => void } {
  let arrive = (): void => {};
  const loaded = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  return { component: () => <p>{label}</p>, loader: () => loaded, arrive: () => arrive() };
}

it('keeps a guarded page mounted, once, while an open page loads', async () => {
  keepSession('jeton');
  const mounts = { count: 0 };
  const credits = slowPage('crédits');
  const { router } = mountRoot(
    { '/accueil': { component: counted('accueil', mounts) }, '/credits': credits },
    '/accueil',
    accountClient({ nickname: 'Pierre' }).client,
  );
  await screen.findByText('accueil');

  act(() => void router.navigate({ to: '/credits' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/credits'));

  expect(screen.getByText('accueil')).toBeTruthy();
  expect(mounts.count).toBe(1);

  act(() => credits.arrive());
  await screen.findByText('crédits');
});

it('keeps an open page mounted, once, while a guarded page loads and the account is asked', async () => {
  keepSession('jeton');
  const mounts = { count: 0 };
  const home = slowPage('accueil');
  const { router } = mountRoot(
    { '/connexion': { component: counted('connexion', mounts) }, '/accueil': home },
    '/connexion',
    accountClient(undefined).client,
  );
  await screen.findByText('connexion');

  act(() => void router.navigate({ to: '/accueil' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/accueil'));

  expect(screen.getByText('connexion')).toBeTruthy();
  expect(mounts.count).toBe(1);
});

it('keeps a guarded page behind its door while the next page loads: a dead session leaves at once', async () => {
  keepSession('jeton');
  const account = accountClient({ nickname: 'Pierre' });
  const { router } = mountRoot(
    {
      '/accueil': { component: () => <p>accueil</p> },
      '/credits': slowPage('crédits'),
      '/connexion': { component: () => <p>connexion</p> },
    },
    '/accueil',
    account.client,
  );
  await screen.findByText('accueil');
  act(() => void router.navigate({ to: '/credits' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/credits'));

  act(() => account.say(null));

  await screen.findByText('connexion');
  expect(screen.queryByText('accueil')).toBeNull();
});

it('keeps its door on an address no route answers: without an account, it leads to the sign-in', async () => {
  const { router } = mountRoot(
    { '/connexion': { component: () => <p>connexion</p> } },
    '/nulle-part',
    accountClient(undefined).client,
  );

  await screen.findByText('connexion');
  expect(router.state.location.pathname).toBe('/connexion');
});

it("lays one desk under the desk's pages, the same from one to the next, and none elsewhere", async () => {
  keepSession('jeton');
  const { router, container } = mountRoot(
    {
      '/accueil': { component: () => <p>accueil</p> },
      '/fonder': { component: () => <p>fonder</p> },
      '/credits': { component: () => <p>crédits</p> },
    },
    '/accueil',
    accountClient({ nickname: 'Pierre' }).client,
  );
  await screen.findByText('accueil');
  const desk = container.querySelector('.os-desk');
  expect(desk).not.toBeNull();

  await act(() => router.navigate({ to: '/fonder' }));
  await screen.findByText('fonder');
  expect(container.querySelector('.os-desk')).toBe(desk);

  await act(() => router.navigate({ to: '/credits' }));
  await screen.findByText('crédits');
  expect(container.querySelector('.os-desk')).toBeNull();
});

it('shows the desk while the door asks for the account of a page opened directly', async () => {
  keepSession('jeton');
  const { container } = mountRoot(
    { '/accueil': { component: () => <p>accueil</p> } },
    '/accueil',
    accountClient(undefined).client,
  );

  await waitFor(() => expect(container.querySelector('.os-desk')).not.toBeNull());
  expect(screen.queryByText('accueil')).toBeNull();
});
