import { useEffect } from 'react';
import { useEntrance } from '@/data/entrance';
import type { MapEngine } from './engine';

/**
 * **The camera's shot as the entrance lifts** (#750): the descent the passage planned, or the
 * camera put on its framing at once when it plans none any more — « passer », a hand on the
 * board, a board that was too long to come. A component of its own: it follows the passage phase
 * by phase, and the map has no reason to render at each.
 */
export function OpeningShot({ engine }: { engine: MapEngine | null }) {
  const entrance = useEntrance();
  const lifted = entrance?.phase === 'lifting' || entrance?.phase === 'shown';
  const shot = lifted ? entrance.shot : undefined;
  useEffect(() => {
    if (engine === null || shot === undefined) return;
    if (shot === null) engine.land();
    else engine.descend(shot.durationMs, shot.delayMs, shot.ease);
  }, [engine, shot]);
  return null;
}
