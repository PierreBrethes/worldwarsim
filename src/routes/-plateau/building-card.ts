import { buildingSheetOf } from '@/domain/building-sheet';
import type { PlayerView } from '@/domain/player-view';
import { unitsOf, type Seated } from '@/domain/troops';
import type { BoardWindow } from './board-search';

/**
 * **Un clic de bâtiment ouvre sa fiche** (#671) : au bureau, en Mondiale, pour les sept familles
 * que `buildingSheetOf` sert. Caserne, port, aérodrome et Centre gardent leur sélection, leur
 * bande ou leur arbre ; le téléphone garde son comportement (#674).
 */
export const opensBuildingSheet = (
  narrow: boolean,
  view: PlayerView,
  buildingId: string,
  now: number,
): boolean => !narrow && buildingSheetOf(view, buildingId, now) !== null;

/** **La porte d'une garnison** : une unité seule se lève comme une pile (#301), plusieurs ouvrent
 *  le panneau. L'observateur garde la ligne, pas la pile : `requirePlayable` refuserait l'ordre. */
export type GarrisonDoor = 'lift' | 'panel';

export const garrisonDoorOf = (
  defeated: boolean,
  garrison: ReadonlyArray<Seated>,
): GarrisonDoor | null =>
  defeated || garrison.length === 0 ? null : unitsOf(garrison).length === 1 ? 'lift' : 'panel';

/**
 * **Ce que le clic sur un mât fait quand la fiche s'ouvre** : `null` quand il suit son chemin
 * classique. La fiche s'ouvre toujours, même sur un bâtiment qui tient une garnison — le QG, où
 * stationne la troupe offerte au lancement : sa ligne « Garnison » est alors la porte de la pile.
 * Une modale de site ouverte se referme, elle resterait braquée sur la mine.
 */
export function buildingClickOf(
  narrow: boolean,
  view: PlayerView,
  buildingId: string,
  now: number,
  windows: ReadonlyArray<BoardWindow>,
  garrison: ReadonlyArray<Seated>,
): {
  windows: BoardWindow[];
  garrison: { units: number; door: GarrisonDoor } | null;
} | null {
  if (!opensBuildingSheet(narrow, view, buildingId, now)) return null;
  const door = garrisonDoorOf(view.me.defeated, garrison);
  return {
    windows: windows.filter((open) => open !== 'site'),
    garrison: door === null ? null : { units: unitsOf(garrison).length, door },
  };
}
