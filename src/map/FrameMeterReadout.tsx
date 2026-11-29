import { useEffect, useState } from 'react';
import { fr } from '@/i18n/fr';
import type { MapEngine } from './engine';
import type { FrameReading } from './engine/frame-meter';

/** `?mesure` dans l'adresse du plateau, en production aussi : la préproduction se mesure là où l'on joue. */
export const wantsFrameMeter = (search: string): boolean =>
  new URLSearchParams(search).has('mesure');

/** Une lecture par seconde : assez pour suivre un geste, et rien qui pèse sur la carte. */
const READ_MS = 1000;

/**
 * **Le compteur d'images** (`frame-meter.ts`) : ce que la carte a dessiné la dernière seconde,
 * ce que son script y a coûté, et les images sautées. Un relevé de mesure, pas une pièce du jeu :
 * il ne s'affiche que demandé, dans un coin, et ne prend aucun clic.
 */
export function FrameMeterReadout({ engine }: { engine: MapEngine }) {
  const [reading, setReading] = useState<FrameReading | null>(null);
  useEffect(() => {
    engine.frameReading();
    const timer = setInterval(() => setReading(engine.frameReading()), READ_MS);
    return () => clearInterval(timer);
  }, [engine]);
  if (reading === null) return null;
  const words = fr.frameMeter;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed top-[64px] left-1/2 z-50 -translate-x-1/2 bg-[var(--ink)] px-[8px] py-[5px] font-(family-name:--font-mono) text-[10px] leading-[1.5] whitespace-pre text-[var(--paper)] opacity-85"
    >
      {[
        words.drawn(reading.drawn / Math.max(reading.seconds, 0.001)),
        words.script(reading.meanMs, reading.worstMs),
        words.stalls(reading.stalls, reading.longestGapMs),
        words.load(reading.calls, reading.triangles),
      ].join('\n')}
    </div>
  );
}
