import { buildingSheetOf } from '@/domain/building-sheet';
import type { PlayerView } from '@/domain/player-view';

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
