import { api } from '../../../convex/_generated/api';
import { convexClient } from '@/data/convexClient';
import type { Seat } from '@/data/session';

/**
 * **The table's figurines, asked for as soon as the lobby says who sits** (#761): the images of
 * the seats' cards, which used to be asked for once the table was drawn. Read from the lobby's
 * answer where the loader left it; not there, or refused, nothing is asked and the page will.
 *
 * The manifest is imported at the call: the lobby's route file reads this module, and what a
 * route file reads every page downloads.
 */
export function warmFigures(seat: Seat): void {
  if (convexClient === null) return;
  const nations = seatedNations(convexClient, seat);
  if (nations.length === 0) return;
  void import('@/emblems/units/manifest')
    .then(({ spriteUrl }) => {
      for (const nation of nations) {
        const url = spriteUrl(nation, 'infantry', 1);
        if (url !== null) new Image().src = url;
      }
    })
    .catch(() => undefined);
}

function seatedNations(client: NonNullable<typeof convexClient>, seat: Seat): readonly string[] {
  try {
    const lobby = client.watchQuery(api.seasons.lobby, seat).localQueryResult();
    return (lobby?.players ?? []).flatMap(({ nation }) => (nation === null ? [] : [nation]));
  } catch {
    return [];
  }
}
