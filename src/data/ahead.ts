import type { AnyRouter } from '@tanstack/react-router';
import type { FunctionArgs, FunctionReference } from 'convex/server';
import { api } from '../../convex/_generated/api';
import { AHEAD_BOUND_MS } from '@/domain/desk';
import { normalizeGameCode } from '@/domain/off-season';
import { convexClient } from './convexClient';
import type { Seat } from './session';

/** One query a page reads at its first render, with the arguments it reads it with. */
export type Ask = {
  readonly query: FunctionReference<'query'>;
  readonly args: Record<string, unknown>;
};

const ask = <Query extends FunctionReference<'query'>>(
  query: Query,
  args: FunctionArgs<Query>,
): Ask => ({ query, args });

/** The account's door reads it before any guarded page shows (`useAccount`, the root). */
const door = (token: string): Ask => ask(api.accounts.me, { token });

/**
 * **What each page reads at its first render** (#761), said once for its loader: the page's own
 * `useQuery`, with the same arguments, shares the subscription and finds the answer there.
 * Nothing without a session or a seat: the door or the page sends back, as they did.
 */
export const homeAsks = (token: string | null): readonly Ask[] =>
  token === null
    ? []
    : [
        door(token),
        ask(api.accounts.seats, { token }),
        ask(api.finalEdition.recent, { token }),
        ask(api.seasons.listings, { token }),
      ];

/** Founding reads nothing of its own: the door alone stands between the player and its sheet. */
export const foundAsks = (token: string): readonly Ask[] => [door(token)];

export const lobbyAsks = (seat: Seat | null): readonly Ask[] =>
  seat === null
    ? []
    : [door(seat.token), ask(api.seasons.lobby, seat), ask(api.messages.recent, seat)];

/** A code that is none asks no invitation: the page refuses it by itself. */
export const invitationAsks = (raw: string, token: string | null): readonly Ask[] => {
  const code = normalizeGameCode(raw);
  return [
    ...(token === null ? [] : [door(token)]),
    ...(code === null
      ? []
      : [ask(api.seasons.invitation, token === null ? { code } : { code, token })]),
  ];
};

/** How long a subscription outlives the wait: the time for the page to take its own. */
const KEPT_MS = 10_000;

/** The router, to know whether a page is on screen: none is before the first one is shown. */
let pages: AnyRouter | null = null;

export function followPages(router: AnyRouter): void {
  pages = router;
}

/**
 * **The next page arrives written** (#761): what it reads is asked for while the page before is
 * still on screen, and the page change waits for the answers. A refusal is an answer, which the
 * page will say; past the bound the page comes anyway and says it is loading.
 *
 * A direct arrival waits for nothing: there is no page to keep in place, and waiting would only
 * hold the desk back. It asks all the same.
 */
export function askAhead(asks: readonly Ask[]): Promise<void> {
  const client = convexClient;
  if (client === null || asks.length === 0) return Promise.resolve();
  const watches = asks.map(({ query, args }) => client.watchQuery(query, args));
  const answered = (watch: (typeof watches)[number]): boolean => {
    try {
      return watch.localQueryResult() !== undefined;
    } catch {
      return true;
    }
  };
  return new Promise((resolve) => {
    let waiting = true;
    const done = (): void => {
      if (!waiting) return;
      waiting = false;
      clearTimeout(bound);
      setTimeout(() => releases.forEach((release) => release()), KEPT_MS);
      resolve();
    };
    const releases = watches.map((watch) =>
      watch.onUpdate(() => {
        if (watches.every(answered)) done();
      }),
    );
    const bound = setTimeout(done, AHEAD_BOUND_MS);
    if (pages?.state.resolvedLocation === undefined || watches.every(answered)) done();
  });
}

const mute = (): void => {};

/**
 * **The code of the pages one goes to next**, asked for while this one is read. Without their
 * loader (`loadRouteChunk`, never `preloadRoute`): what a loader asks is kept ten seconds, and
 * the click may come later. A failure is mute: the click asks again.
 */
export function warmPages(
  router: AnyRouter,
  paths: ReadonlyArray<'/accueil' | '/fonder' | '/salon' | '/plateau'>,
): void {
  for (const path of paths) {
    void Promise.resolve(router.loadRouteChunk(router.routesByPath[path])).catch(mute);
  }
}
