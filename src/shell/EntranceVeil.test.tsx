// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginEntrance,
  boardReady,
  dismissEntrance,
  entranceNow,
  type EntranceCard,
} from '@/data/entrance';
import { HUD_ENTER_MS } from '@/domain/entrance';
import { fr } from '@/i18n/fr';
import { EntranceVeil, HoldEntrance } from './EntranceVeil';

/**
 * **One veil above the pages** (#751): it covers a direct arrival on the board from its first
 * image, plays the launch's ceremony and a resumed nation's card, and is gone when the board will
 * not come. A real router under it, the real store behind it.
 */
const LAUNCH: EntranceCard = { kind: 'launch', region: 'le monde', pace: '7 jours', players: 4 };
const RESUME: EntranceCard = {
  kind: 'resume',
  flag: 'url(france.svg)',
  name: 'France',
  seed: 'Mondiale · jour 1 sur 7',
  sum: 'fin dans 6 j 23 h',
};

type Pages = Partial<Record<string, () => ReactNode>>;

/** `own`: a page of the test's own in place of the bare one, by its path. */
function mount(path: string, own: Pages = {}) {
  const root = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <EntranceVeil />
      </>
    ),
  });
  const page = (at: string) =>
    createRoute({
      getParentRoute: () => root,
      path: at,
      component: own[at] ?? (() => <p>page {at}</p>),
    });
  const router = createRouter({
    routeTree: root.addChildren([page('/accueil'), page('/salon'), page('/plateau')]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router} />);
  return router;
}

/** A page that begins its passage as it shows, as the home does for a straight entry. */
const straightToBoard = vi.fn();
function Straight() {
  useEffect(() => beginEntrance(RESUME, straightToBoard), []);
  return <p>page /accueil</p>;
}

const veil = () => document.querySelector<HTMLElement>('.entrance');
const shown = async (path: string, own: Pages = {}) => {
  const router = mount(path, own);
  await screen.findByText(`page ${path}`);
  return router;
};

beforeEach(() => {
  // The router waits on real promises; the passage's own clock is the one that is jumped.
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});

afterEach(() => {
  cleanup();
  dismissEntrance();
  straightToBoard.mockClear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a direct arrival on the board', () => {
  it('is covered from its first image, and says the board is being prepared', async () => {
    await shown('/plateau');
    expect(veil()?.dataset).toMatchObject({ kind: 'direct', phase: 'held' });
    expect(screen.getByRole('status').textContent).toBe(fr.board.loading);
  });

  it('lifts on the drawn board, lets the hand through, and goes once the HUD is in', async () => {
    await shown('/plateau');
    act(() => boardReady(true));
    expect(veil()?.dataset.phase).toBe('lifting');
    expect(veil()?.style.getPropertyValue('--lift')).toBe('520ms');
    act(() => {
      vi.advanceTimersByTime(520 + HUD_ENTER_MS);
    });
    expect(veil()).toBeNull();
  });

  it('covers nothing on another page', async () => {
    await shown('/accueil');
    expect(veil()).toBeNull();
    expect(entranceNow()).toBeNull();
  });

  it('covers the board reached from another page', async () => {
    const router = await shown('/accueil');
    await act(() => router.navigate({ to: '/plateau' }));
    expect(veil()?.dataset.kind).toBe('direct');
  });
});

describe('a passage whose board will not come', () => {
  it('ends when another page shows under a veil that holds', async () => {
    const router = await shown('/plateau');
    await act(() => router.navigate({ to: '/salon' }));
    await waitFor(() => expect(veil()).toBeNull());
    expect(entranceNow()).toBeNull();
  });

  it('goes on while it still covers the page it started from', async () => {
    await shown('/accueil');
    act(() => beginEntrance(RESUME, () => {}));
    expect(veil()?.dataset).toMatchObject({ kind: 'resume', phase: 'covering' });
  });

  it('is the page’s own when the page begins it as it shows: a straight entry is not ended', async () => {
    const router = await shown('/salon', { '/accueil': Straight });
    await act(() => router.navigate({ to: '/accueil' }));
    await screen.findByText('page /accueil');
    expect(veil()?.dataset).toMatchObject({ kind: 'resume', phase: 'covering' });
    act(() => {
      vi.advanceTimersByTime(440);
    });
    expect(straightToBoard).toHaveBeenCalledTimes(1);
  });

  it('ends when its page is left before the veil covers it: nobody is pulled to a board they left', async () => {
    const router = await shown('/accueil');
    const toBoard = vi.fn();
    act(() => beginEntrance(RESUME, toBoard));
    await act(() => router.navigate({ to: '/salon' }));
    await waitFor(() => expect(veil()).toBeNull());
    expect(entranceNow()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(440);
    });
    expect(toBoard).not.toHaveBeenCalled();
  });
});

describe('a part of the board that is still loading', () => {
  it('holds the veil over a drawn map, and lets it lift once the part has come', async () => {
    let arrive: (part: { default: () => ReactNode }) => void = () => {};
    const Part = lazy(
      () =>
        new Promise<{ default: () => ReactNode }>((resolve) => {
          arrive = resolve;
        }),
    );
    await shown('/plateau', {
      '/plateau': () => (
        <>
          <p>page /plateau</p>
          <Suspense fallback={<HoldEntrance />}>
            <Part />
          </Suspense>
        </>
      ),
    });
    act(() => boardReady(true));
    expect(veil()?.dataset.phase).toBe('held');

    await act(async () => {
      arrive({ default: () => <p>part</p> });
      await Promise.resolve();
    });
    await screen.findByText('part');
    expect(veil()?.dataset.phase).toBe('lifting');
  });
});

describe('the launch', () => {
  it('plays its ceremony over the lobby: the seal, then the title', async () => {
    await shown('/salon');
    act(() => beginEntrance(LAUNCH, () => {}));
    expect(veil()?.dataset).toMatchObject({ kind: 'launch', phase: 'covering', cue: '1' });
    expect(screen.getByText(fr.launchSequence.order)).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(veil()?.dataset.cue).toBe('2');
    expect(document.querySelector('.entrance-flash')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(650);
    });
    expect(veil()?.dataset.cue).toBe('3');
    expect(screen.getByText(fr.launchSequence.season)).toBeTruthy();
    expect(screen.getByText(fr.launchSequence.summary('le monde', '7 jours', 4))).toBeTruthy();
  });

  it('offers « passer », which shows the title at once and holds for the board', async () => {
    await shown('/salon');
    const toBoard = vi.fn();
    act(() => beginEntrance(LAUNCH, toBoard));
    fireEvent.click(screen.getByRole('button', { name: fr.launchSequence.skip }));
    expect(toBoard).toHaveBeenCalledTimes(1);
    expect(veil()?.dataset).toMatchObject({ phase: 'held', cue: '3' });
    expect(screen.queryByRole('button', { name: fr.launchSequence.skip })).toBeNull();
  });

  it('keeps « passer » over the descent, until the HUD comes in', async () => {
    const router = await shown('/salon');
    act(() => beginEntrance(LAUNCH, () => void router.navigate({ to: '/plateau' })));
    await act(async () => {
      vi.advanceTimersByTime(3400);
      await Promise.resolve();
    });
    act(() => boardReady(false));
    expect(veil()?.dataset.phase).toBe('lifting');
    expect(screen.getByRole('button', { name: fr.launchSequence.skip })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(350 + 2200 - 380);
    });
    expect(document.documentElement.dataset.entry).toBe('entering');
    expect(screen.queryByRole('button', { name: fr.launchSequence.skip })).toBeNull();
  });
});

describe('a resumed seat', () => {
  it('shows its nation’s card: flag, edition, name, what is left', async () => {
    await shown('/accueil');
    act(() => beginEntrance(RESUME, () => {}));
    expect(screen.getByText('France')).toBeTruthy();
    expect(screen.getByText('Mondiale · jour 1 sur 7')).toBeTruthy();
    expect(screen.getByText('fin dans 6 j 23 h')).toBeTruthy();
    expect(document.querySelector<HTMLElement>('.entrance-flag')?.style.backgroundImage).toContain(
      'france.svg',
    );
    expect(screen.queryByRole('button', { name: fr.launchSequence.skip })).toBeNull();
  });

  it('says the board is being prepared when it is long to come', async () => {
    await shown('/accueil');
    act(() => beginEntrance(RESUME, () => {}));
    act(() => {
      vi.advanceTimersByTime(440);
    });
    expect(veil()?.dataset.phase).toBe('held');
    act(() => {
      vi.advanceTimersByTime(3999);
    });
    expect(veil()?.dataset.late).toBeUndefined();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(veil()?.dataset.late).toBe('true');
    expect(screen.getByRole('status').textContent).toBe(fr.board.loading);
  });
});
