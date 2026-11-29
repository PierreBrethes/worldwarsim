import { EDGE_MARGIN, HALF_BADGE } from '@/domain/indicators';
import type { BoardInsets } from '@/shell/viewport';

/** The board's insets widened by the band where the edge tokens stand. */
export const bandOf = ({ top, right, bottom, left }: BoardInsets): BoardInsets => {
  const band = EDGE_MARGIN + HALF_BADGE;
  return { top: top + band, right: right + band, bottom: bottom + band, left: left + band };
};

/** What the personal board's band covers of the layer's bottom. */
export function matBand(layer: HTMLElement | null): number {
  const pixelsOf = (name: string) =>
    Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
  const bottom = layer?.getBoundingClientRect().bottom ?? window.innerHeight;
  return Math.max(
    0,
    Math.max(pixelsOf('--mat-rise'), pixelsOf('--board-bottom')) - (window.innerHeight - bottom),
  );
}

/**
 * **Le bord gauche là où seule la colonne couvre** (#669) : les insets sans la carte « à faire »,
 * dont `cardZone` dit le bas. Sans `leftBelow`, les insets tels quels.
 */
export const aboveCard = (insets: BoardInsets): BoardInsets =>
  insets.leftBelow ? { ...insets, left: insets.leftBelow.above } : insets;

/** Ce que la carte « à faire » prend de la carte, en pixels de couche, ou `null` sans elle. */
export function cardZone(
  insets: BoardInsets,
  height: number,
): { left: number; top: number; right: number; bottom: number } | null {
  const below = insets.leftBelow;
  return below ? { left: 0, top: below.from, right: below.width, bottom: height } : null;
}
