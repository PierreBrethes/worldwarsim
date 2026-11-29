import type { AnyRouter } from '@tanstack/react-router';
import { api } from '../../../convex/_generated/api';
import { convexClient } from '@/data/convexClient';
import type { Seat } from '@/data/session';
import { READY_BOUND_MS } from '@/domain/entrance';

const mute = (): void => {};

/**
 * **The board's files, asked for while the player is still on the page before it** (#751): its
 * code, the atlas and its sheets, the regions. The entrance's veil then waits for a map that only
 * has to be drawn. None of it depends on a seat, each loader keeps what it fetched for the board
 * to find, and a failure is mute: the board asks again.
 *
 * The route's code is asked from the router without its loader (`loadRouteChunk`, never
 * `preloadRoute`): the loader reads the active seat, which the page before the board has not set
 * yet, and its answer would be kept. Everything is imported at the call: these modules reach the
 * engine's frame, so three.js, and the pages that warm the board must not carry it.
 */
export function warmBoard(
  router: AnyRouter,
  { personalBoard }: { readonly personalBoard: boolean },
): void {
  void Promise.resolve(router.loadRouteChunk(router.routesByPath['/plateau'])).catch(mute);
  void import('@/data/loadGame').then((module) => module.loadGeometry()).catch(mute);
  void import('@/data/atlas').then((module) => module.loadNearAtlas()).catch(mute);
  void import('@/domain/world')
    .then((module) => Promise.all([module.loadRegionTypes(), module.loadRegionIndex()]))
    .catch(mute);
  // A Blitz has no personal board: its code is nobody's to wait for.
  if (personalBoard) void import('./PersonalBoard').catch(mute);
}

/**
 * **The seat's view, asked for as the passage starts**: the board subscribes with the same
 * arguments (`useBoardView`) and shares this subscription instead of opening one. Let go once the
 * board has had the time to take its own.
 */
export function warmView({ token, seasonId }: Seat): void {
  if (convexClient === null) return;
  const release = convexClient.watchQuery(api.view.playerView, { token, seasonId }).onUpdate(mute);
  setTimeout(release, READY_BOUND_MS);
}
