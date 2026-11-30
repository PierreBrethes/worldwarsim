import type { MapMotion } from './map-motion';

/**
 * **The desk and its sheets** (#759, #760). Sign-in, home, founding, lobby and invitation are
 * sheets laid on one dark engraved world: the desk stays while they change, and a sheet lifts off
 * it before the next one lands. The front page, the credits, a final edition and the board have
 * a backdrop of their own.
 */
export const onDesk = (pathname: string): boolean =>
  pathname === '/connexion' ||
  pathname === '/accueil' ||
  pathname === '/fonder' ||
  pathname === '/salon' ||
  pathname.startsWith('/rejoindre/');

/**
 * How long a sheet takes to lift off the desk; the page change waits that long.
 * @a-mesurer the review's mock-up of 29/11 (200 ms, accelerating); to tune on the preprod
 */
export const SHEET_LIFT_MS = 200;

/**
 * How long a sheet takes to land, then a block of the lobby, and how far apart its blocks start.
 * @a-mesurer the review's mock-up of 29/11 (280 ms, 260 ms, 45 ms); to tune on the preprod
 */
export const SHEET_LAND_MS = 280;
export const BLOCK_LAND_MS = 260;
export const BLOCK_STAGGER_MS = 45;

/**
 * **How long a page change is held for the sheets to lift**: between two pages of the desk, and
 * not with animations off — nothing moves there, so nothing waits. Toward the board the
 * entrance's veil covers the page (#751); toward a page off the desk the cut is the one it was.
 */
export function liftHoldOf({
  from,
  to,
  motion,
}: {
  /** The page on screen; none before the first one. */
  readonly from: string | undefined;
  readonly to: string;
  readonly motion: MapMotion;
}): number {
  if (motion === 'off' || from === undefined || from === to) return 0;
  return onDesk(from) && onDesk(to) ? SHEET_LIFT_MS : 0;
}

/**
 * How long a page change waits for what the next page reads: past it the page comes anyway, and
 * says it is loading. The page before stays in place, and answers, meanwhile.
 * @a-mesurer one second, about where a click starts to read as unanswered; to tune on the preprod, on a slow line
 */
export const AHEAD_BOUND_MS = 1000;
