import { useCallback, useEffect, useRef } from 'react';
import { boardReady, entranceNow, plannedBack } from '@/data/entrance';
import type { LonLat } from '@/domain/geo';
import type { MapEngine } from './engine';

type Focus = {
  readonly ids: ReadonlyArray<string>;
  readonly places?: ReadonlyArray<LonLat>;
  readonly lift?: number;
  readonly distance?: number;
  readonly onPiece?: boolean;
};

/**
 * **The board's opening, on the map's side** (#750). Until the board is shown, nobody is there to
 * follow a journey: a focus puts the camera, held back when the entrance has a descent to play.
 * The function it gives does that and says so; `false`, the board is shown and the caller sends
 * the camera as it always did.
 *
 * Once the map is `dressed` — its regions inked and its near level drawn, or their bound passed —
 * the next whole image tells the entrance the board is ready. Under a sheet that covers the map
 * no image is drawn, and it is ready as it is. Told once per engine.
 */
export function useBoardOpening(
  engine: MapEngine | null,
  {
    dressed,
    covered,
    still,
  }: {
    readonly dressed: boolean;
    readonly covered: boolean;
    /** A Blitz opens on its theatre and stays there: its frame is the whole board already. */
    readonly still: boolean;
  },
): (focus: Focus) => boolean {
  /** The engine the board was shown with. */
  const shown = useRef<MapEngine | null>(null);
  /** Whether the camera was held back for a descent, as the engine said when it was put. */
  const descent = useRef(false);
  const motionless = useRef(still);
  useEffect(() => {
    motionless.current = still;
  }, [still]);

  useEffect(() => {
    if (engine === null || !dressed || shown.current === engine) return;
    const tell = () => {
      shown.current = engine;
      boardReady(motionless.current || !descent.current);
    };
    if (covered) return tell();
    return engine.whenDrawn(tell);
  }, [engine, dressed, covered]);

  return useCallback(
    (focus: Focus): boolean => {
      if (engine === null) return false;
      const phase = entranceNow()?.phase;
      // A veil that holds over a board already drawn still hides it: the camera is put there too.
      if (shown.current === engine && phase !== 'covering' && phase !== 'held') return false;
      descent.current = engine.openOn(
        focus.ids,
        focus.places ?? [],
        focus.lift ?? 0,
        focus.distance,
        focus.onPiece,
        motionless.current ? 1 : plannedBack(),
      );
      return true;
    },
    [engine],
  );
}
