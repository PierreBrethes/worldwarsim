import { getFunctionName } from 'convex/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AHEAD_BOUND_MS } from '@/domain/desk';
import type { Seat } from './session';

/**
 * **What the next page reads, asked for ahead** (#761). The client is a witness: each query
 * answers when the test says so, and what is read is when the wait ends and how long each
 * subscription is kept.
 */
type Served = { value: unknown; refused: boolean; listeners: Set<() => void>; released: number };
const served = new Map<string, Served>();
const watchQuery = vi.fn((query: Parameters<typeof getFunctionName>[0], args: unknown) => {
  const key = `${getFunctionName(query)} ${JSON.stringify(args)}`;
  const entry = served.get(key) ?? {
    value: undefined,
    refused: false,
    listeners: new Set(),
    released: 0,
  };
  served.set(key, entry);
  return {
    localQueryResult: () => {
      if (entry.refused) throw new Error('NO_SEAT');
      return entry.value;
    },
    onUpdate: (listener: () => void) => {
      entry.listeners.add(listener);
      return () => {
        entry.listeners.delete(listener);
        entry.released += 1;
      };
    },
  };
});
/** No backend configured (a build without `VITE_CONVEX_URL`): the client is `null`. */
const backend = { configured: true };
vi.mock('./convexClient', () => ({
  get convexClient() {
    return backend.configured ? { watchQuery } : null;
  },
}));

const { askAhead, followPages, homeAsks, invitationAsks, lobbyAsks, warmPages } =
  await import('./ahead');

const answer = (key: string, value: unknown) => {
  const entry = served.get(key)!;
  entry.value = value;
  entry.listeners.forEach((listener) => listener());
};
const refuse = (key: string) => {
  const entry = served.get(key)!;
  entry.refused = true;
  entry.listeners.forEach((listener) => listener());
};
/** A page is on screen, or none yet: what the router says once a first page has been shown. */
const shown = (yes: boolean) =>
  followPages({
    state: { resolvedLocation: yes ? { pathname: '/connexion' } : undefined },
  } as never);
const settled = (wait: Promise<void>) => {
  const state = { done: false };
  void wait.then(() => {
    state.done = true;
  });
  return state;
};
const KEPT_MS = 10_000;
const SEAT = { token: 'jeton', seasonId: 'season-1' } as unknown as Seat;
const LOBBY = 'seasons:lobby {"token":"jeton","seasonId":"season-1"}';
const WIRE = 'messages:recent {"token":"jeton","seasonId":"season-1"}';
const ME = 'accounts:me {"token":"jeton"}';

beforeEach(() => {
  vi.useFakeTimers();
  served.clear();
  watchQuery.mockClear();
  backend.configured = true;
  shown(true);
});
afterEach(() => vi.useRealTimers());

describe('askAhead', () => {
  it('waits until every query has answered, a refusal being an answer the page will say', async () => {
    const wait = settled(askAhead(lobbyAsks(SEAT)));
    await vi.advanceTimersByTimeAsync(0);
    expect(wait.done).toBe(false);

    answer(ME, { nickname: 'Pierre' });
    answer(WIRE, { messages: [] });
    await vi.advanceTimersByTimeAsync(0);
    expect(wait.done).toBe(false);

    refuse(LOBBY);
    await vi.advanceTimersByTimeAsync(0);
    expect(wait.done).toBe(true);
  });

  it('waits no longer than the bound: the page comes and says it is loading', async () => {
    const wait = settled(askAhead(lobbyAsks(SEAT)));
    await vi.advanceTimersByTimeAsync(AHEAD_BOUND_MS - 1);
    expect(wait.done).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(wait.done).toBe(true);
  });

  it('waits for nothing when what it asks is already there', async () => {
    void askAhead(lobbyAsks(SEAT));
    answer(ME, { nickname: 'Pierre' });
    answer(WIRE, { messages: [] });
    answer(LOBBY, { status: 'lobby' });

    const wait = settled(askAhead(lobbyAsks(SEAT)));
    await vi.advanceTimersByTimeAsync(0);
    expect(wait.done).toBe(true);
  });

  it('waits for nothing at a direct arrival, and asks all the same', async () => {
    shown(false);
    const wait = settled(askAhead(lobbyAsks(SEAT)));
    await vi.advanceTimersByTimeAsync(0);

    expect(wait.done).toBe(true);
    expect([...served.keys()].sort()).toEqual([ME, WIRE, LOBBY].sort());
    expect(served.get(LOBBY)!.listeners.size).toBe(1);
  });

  it('keeps each subscription ten seconds past the wait, the time for the page to take its own', async () => {
    void askAhead(lobbyAsks(SEAT));
    answer(ME, { nickname: 'Pierre' });
    answer(WIRE, { messages: [] });
    answer(LOBBY, { status: 'lobby' });
    await vi.advanceTimersByTimeAsync(KEPT_MS - 1);
    expect(served.get(LOBBY)!.released).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect([ME, WIRE, LOBBY].map((key) => served.get(key)!.released)).toEqual([1, 1, 1]);
  });

  it('asks nothing when there is nothing to ask', async () => {
    const wait = settled(askAhead([]));
    await vi.advanceTimersByTimeAsync(0);
    expect(wait.done).toBe(true);
    expect(watchQuery).not.toHaveBeenCalled();
  });

  it('asks and waits for nothing without a backend: the pages say what is missing', async () => {
    backend.configured = false;
    const wait = settled(askAhead(lobbyAsks(SEAT)));
    await vi.advanceTimersByTimeAsync(0);
    expect(wait.done).toBe(true);
    expect(watchQuery).not.toHaveBeenCalled();
  });
});

const named = (asks: ReturnType<typeof homeAsks>) =>
  asks.map(({ query, args }) => `${getFunctionName(query)} ${JSON.stringify(args)}`).sort();

describe('what each page asks', () => {
  it('asks the home’s four readings with the session, and nothing without one', () => {
    expect(named(homeAsks('jeton'))).toEqual([
      'accounts:me {"token":"jeton"}',
      'accounts:seats {"token":"jeton"}',
      'finalEdition:recent {"token":"jeton"}',
      'seasons:listings {"token":"jeton"}',
    ]);
    expect(homeAsks(null)).toEqual([]);
  });

  it('asks the lobby’s table, its wire and the door’s account with the seat, and nothing without one', () => {
    expect(named(lobbyAsks(SEAT))).toEqual([ME, WIRE, LOBBY].sort());
    expect(lobbyAsks(null)).toEqual([]);
  });

  it('asks the invitation by its normalised code, with the session when there is one', () => {
    expect(named(invitationAsks('k7q2px', null))).toEqual(['seasons:invitation {"code":"K7Q2PX"}']);
    expect(named(invitationAsks('k7q2px', 'jeton'))).toEqual([
      ME,
      'seasons:invitation {"code":"K7Q2PX","token":"jeton"}',
    ]);
  });

  it('asks no invitation for a code that is none: the page refuses it by itself', () => {
    expect(invitationAsks('???', null)).toEqual([]);
    expect(named(invitationAsks('???', 'jeton'))).toEqual([ME]);
  });
});

describe('warmPages', () => {
  const pages = () => ({
    loadRouteChunk: vi.fn(() => Promise.resolve()),
    preloadRoute: vi.fn(),
    routesByPath: { '/fonder': { id: '/fonder' }, '/salon': { id: '/salon' } },
  });

  it('asks for the code of the pages one goes to next, and runs no loader', () => {
    const router = pages();
    warmPages(router as never, ['/fonder', '/salon']);
    expect(router.loadRouteChunk.mock.calls).toEqual([[{ id: '/fonder' }], [{ id: '/salon' }]]);
    expect(router.preloadRoute).not.toHaveBeenCalled();
  });

  it('is mute when a file does not come: the click asks again', async () => {
    vi.useRealTimers();
    const router = pages();
    router.loadRouteChunk.mockImplementation(() => Promise.reject(new Error('offline')));
    warmPages(router as never, ['/salon']);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});
