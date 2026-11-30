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
import { afterEach, expect, it, vi } from 'vitest';
import { holdForSheets } from '@/data/sheets';
import { OffSeasonPage } from './OffSeason';

vi.mock('@/data/mapMotion', () => ({ mapMotionNow: () => 'full' }));
/** jsdom does not scroll: the router restores the scroll at each page, and jsdom says so. */
vi.stubGlobal('scrollTo', () => {});

afterEach(cleanup);

it('marks a page of the desk as lifting, and deaf, until the next one takes its place', async () => {
  const root = createRootRoute({ component: Outlet });
  const page = (path: string, label: string) =>
    createRoute({
      getParentRoute: () => root,
      path,
      component: () => <OffSeasonPage>{label}</OffSeasonPage>,
    });
  const router = createRouter({
    routeTree: root.addChildren([page('/accueil', 'accueil'), page('/fonder', 'fonder')]),
    history: createMemoryHistory({ initialEntries: ['/accueil'] }),
  });
  holdForSheets(router);
  render(<RouterProvider router={router} />);
  const home = await screen.findByText('accueil');
  expect(home.hasAttribute('data-lifting')).toBe(false);
  expect(home.hasAttribute('inert')).toBe(false);

  act(() => void router.navigate({ to: '/fonder' }));

  await waitFor(() => expect(home.hasAttribute('data-lifting')).toBe(true));
  expect(home.hasAttribute('inert')).toBe(true);
  const next = await screen.findByText('fonder');
  expect(next.hasAttribute('data-lifting')).toBe(false);
  expect(next.hasAttribute('inert')).toBe(false);
});
