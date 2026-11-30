// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { getFunctionName } from 'convex/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { followPages } from '@/data/ahead';
import { forgetSession, keepSeat, keepSession, type Seat } from '@/data/session';

/**
 * **The next page arrives written** (#761): the real loaders of the home, the lobby and the
 * invitation, on witness pages. The server answers when the test says so; what is read is which
 * page is on screen meanwhile.
 */
type Served = { value: unknown; listeners: Set<() => void> };
const served = vi.hoisted(() => new Map<string, Served>());
vi.mock('@/data/convexClient', () => ({
  convexClient: {
    watchQuery: (query: Parameters<typeof getFunctionName>[0], args: unknown) => {
      const key = `${getFunctionName(query)} ${JSON.stringify(args)}`;
      const entry = served.get(key) ?? { value: undefined, listeners: new Set() };
      served.set(key, entry);
      return {
        localQueryResult: () => entry.value,
        onUpdate: (listener: () => void) => {
          entry.listeners.add(listener);
          return () => entry.listeners.delete(listener);
        },
      };
    },
  },
}));
const figures = vi.hoisted(() => ({ warmFigures: vi.fn() }));
vi.mock('./-salon/figures', () => figures);
vi.stubGlobal('scrollTo', () => {});

const { Route: home } = await import('./accueil');
const { Route: lobby } = await import('./salon');
const { Route: invitation } = await import('./rejoindre.$code');

const answerAll = () => {
  for (const entry of served.values()) {
    entry.value = {};
    entry.listeners.forEach((listener) => listener());
  }
};

/** The real route's own loader, read from its file: a witness page stands for the page. */
function loaderOf<Loader>(route: { readonly options: { readonly loader?: Loader } }): Loader {
  if (route.options.loader === undefined) throw new Error('this route has no loader');
  return route.options.loader;
}

const witness = (path: string) => () => <p>{path}</p>;

function mount(at: string) {
  const root = createRootRoute({ component: Outlet });
  const getParentRoute = () => root;
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute, path: '/connexion', component: witness('/connexion') }),
      createRoute({
        getParentRoute,
        path: '/accueil',
        component: witness('/accueil'),
        loader: loaderOf(home),
      }),
      createRoute({
        getParentRoute,
        path: '/salon',
        component: witness('/salon'),
        loader: loaderOf(lobby),
      }),
      createRoute({
        getParentRoute,
        path: '/rejoindre/$code',
        component: witness('/rejoindre/$code'),
        loader: loaderOf(invitation),
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  followPages(router);
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  served.clear();
  figures.warmFigures.mockClear();
  keepSession('jeton');
});
afterEach(() => {
  cleanup();
  forgetSession();
});

it('keeps the page before on screen until what the home reads has answered', async () => {
  const router = mount('/connexion');
  await screen.findByText('/connexion');

  act(() => void router.navigate({ to: '/accueil' }));
  await waitFor(() => expect(served.size).toBe(4));
  expect(screen.getByText('/connexion')).toBeTruthy();
  expect(screen.queryByText('/accueil')).toBeNull();

  act(answerAll);
  await screen.findByText('/accueil');
});

it('waits the same for a page already seen: no answer of an earlier visit is shown for today’s', async () => {
  const router = mount('/connexion');
  await screen.findByText('/connexion');
  act(() => void router.navigate({ to: '/accueil' }));
  await waitFor(() => expect(served.size).toBe(4));
  act(answerAll);
  await screen.findByText('/accueil');
  await act(() => router.navigate({ to: '/connexion' }));
  await screen.findByText('/connexion');

  // The earlier subscriptions are let go: the second visit asks again, and has no answer yet.
  served.clear();
  act(() => void router.navigate({ to: '/accueil' }));
  await waitFor(() => expect(served.size).toBe(4));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.getByText('/connexion')).toBeTruthy();
  expect(screen.queryByText('/accueil')).toBeNull();

  act(answerAll);
  await screen.findByText('/accueil');
});

it('waits for nothing at a direct arrival: there is no page to keep in place, and it asks all the same', async () => {
  mount('/accueil');

  await screen.findByText('/accueil');
  expect(served.size).toBe(4);
});

it('asks nothing without a session: the account’s door sends back by itself', async () => {
  forgetSession();
  const router = mount('/connexion');
  await screen.findByText('/connexion');

  await act(() => router.navigate({ to: '/accueil' }));

  await screen.findByText('/accueil');
  expect(served.size).toBe(0);
});

it('asks for the lobby’s figurines once its table has answered, and holds the page for none', async () => {
  keepSeat('season-1' as Seat['seasonId']);
  const router = mount('/connexion');
  await screen.findByText('/connexion');

  act(() => void router.navigate({ to: '/salon' }));
  await waitFor(() =>
    expect(served.has('seasons:lobby {"token":"jeton","seasonId":"season-1"}')).toBe(true),
  );
  expect(figures.warmFigures).not.toHaveBeenCalled();

  act(answerAll);
  await screen.findByText('/salon');
  expect(figures.warmFigures).toHaveBeenCalledWith({ token: 'jeton', seasonId: 'season-1' });
});

it('asks for the invitation by the code of the address', async () => {
  forgetSession();
  const router = mount('/connexion');
  await screen.findByText('/connexion');

  act(() => void router.navigate({ to: '/rejoindre/$code', params: { code: 'k7q2px' } }));

  await waitFor(() => expect([...served.keys()]).toEqual(['seasons:invitation {"code":"K7Q2PX"}']));
});
