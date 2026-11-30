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
import { SHEET_LIFT_MS } from '@/domain/desk';
import type { MapMotion } from '@/domain/map-motion';
import { holdForSheets, useLifting } from './sheets';

const motion = vi.hoisted(() => ({ now: 'full' as MapMotion }));
vi.mock('./mapMotion', () => ({ mapMotionNow: () => motion.now }));
/** jsdom does not scroll: the router restores the scroll at each page, and jsdom says so each time. */
vi.stubGlobal('scrollTo', () => {});

afterEach(() => {
  cleanup();
  motion.now = 'full';
});

/** What each sheet was told, render after render. */
type Told = Record<string, boolean[]>;

function mount(at: string, { laid = true }: { laid?: boolean } = {}) {
  const told: Told = {};
  const sheet = (label: string) =>
    function Sheet() {
      const lifting = useLifting(laid);
      (told[label] ??= []).push(lifting);
      return <p data-lifting={lifting || undefined}>{label}</p>;
    };
  const root = createRootRoute({ component: Outlet });
  const page = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    routeTree: root.addChildren([
      page('/accueil', sheet('accueil')),
      page('/fonder', sheet('fonder')),
      page('/salon', sheet('salon')),
      page('/plateau', () => <p>plateau</p>),
    ]),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  holdForSheets(router);
  render(<RouterProvider router={router} />);
  return { router, told };
}

const lifting = (label: string): boolean => screen.getByText(label).hasAttribute('data-lifting');

it('holds the change between two pages of the desk while the sheet lifts, then lays the next', async () => {
  const { router, told } = mount('/accueil');
  await screen.findByText('accueil');

  act(() => void router.navigate({ to: '/fonder' }));

  await waitFor(() => expect(lifting('accueil')).toBe(true));
  expect(screen.queryByText('fonder')).toBeNull();
  await screen.findByText('fonder');
  expect(screen.queryByText('accueil')).toBeNull();
  expect(told.fonder).toEqual([false]);
});

it('lays the first page at once: there is no sheet to lift', async () => {
  const { told } = mount('/accueil');

  await screen.findByText('accueil');

  expect(told.accueil).toEqual([false]);
});

it('holds nothing toward the board: the entrance covers the page itself', async () => {
  const { router, told } = mount('/accueil');
  await screen.findByText('accueil');

  act(() => void router.navigate({ to: '/plateau' }));

  await screen.findByText('plateau');
  expect(told.accueil).not.toContain(true);
});

it('holds nothing with animations off', async () => {
  motion.now = 'off';
  const { router, told } = mount('/accueil');
  await screen.findByText('accueil');

  act(() => void router.navigate({ to: '/fonder' }));

  await screen.findByText('fonder');
  expect(told.accueil).not.toContain(true);
});

it('puts the sheet back when the change gives way to another that keeps the page', async () => {
  const { router } = mount('/accueil');
  await screen.findByText('accueil');
  act(() => void router.navigate({ to: '/fonder' }));
  await waitFor(() => expect(lifting('accueil')).toBe(true));

  act(() => void router.navigate({ to: '/accueil' }));

  await waitFor(() => expect(lifting('accueil')).toBe(false));
  expect(screen.queryByText('fonder')).toBeNull();
});

it('leaves the sheet lifted when a newer change has taken it: the older one, ending, does not lay it back', async () => {
  const { router, told } = mount('/accueil');
  await screen.findByText('accueil');
  act(() => void router.navigate({ to: '/fonder' }));
  await waitFor(() => expect(lifting('accueil')).toBe(true));

  // Half-way through the first lift, another page of the desk is asked for: it holds in turn.
  await new Promise((resolve) => setTimeout(resolve, SHEET_LIFT_MS / 2));
  act(() => void router.navigate({ to: '/salon' }));

  await screen.findByText('salon');
  expect(screen.queryByText('fonder')).toBeNull();
  expect(told.accueil!.slice(told.accueil!.indexOf(true))).not.toContain(false);
});

it('holds nothing for a page that has laid nothing on the desk: there is no sheet to lift', async () => {
  const { router, told } = mount('/accueil', { laid: false });
  await screen.findByText('accueil');

  act(() => void router.navigate({ to: '/fonder' }));

  await screen.findByText('fonder');
  expect(told.accueil).not.toContain(true);
});
