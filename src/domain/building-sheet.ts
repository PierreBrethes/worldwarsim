import {
  EXTRACTION_PER_HOUR,
  LISTENING_COAL_PER_HOUR,
  LISTENING_STATION_RADIUS_KM,
  STORAGE_CAP_PER_LEVEL,
} from '../../convex/constants';
import { atMaxHqLevel, queuedAt, upgradeHold, type UpgradeHold } from './construction';
import { produces, YIELD_OF } from './economy';
import { heapFullIn, heapMarkOf, heapReadingOf } from './heap-reading';
import { canonicalBuildingKey, type BuildingKey, type ResourceKey } from './ids';
import { levelGain, speedsUp } from './level-speed';
import { workMinutesLeft, type Building, type Cost, type PlayerView } from './player-view';

/** Ce que la fiche d'un bâtiment dit de lui, dans l'ordre où elle l'affiche (#673). */
export type BuildingSheet = {
  readonly id: string;
  readonly key: BuildingKey;
  readonly name: string;
  readonly regionName: string;
  readonly level: number;
  /** Relié ou hors réseau : seulement ce qui produit, et seulement si la vue sait la région. */
  readonly network: 'linked' | 'unlinked' | null;
  /** Frappé ou saboté (ADR 0046 §7), et l'heure où il revient intact. */
  readonly integrity: {
    readonly state: 'damaged' | 'disabled';
    readonly restoresAt: number;
  } | null;
  readonly captured: boolean;
  /** Ce qu'il rend aujourd'hui, par destination : le stock national ou le tas à son pied. `alone` :
   *  la fondation au-delà du niveau 1, dont la part nationale « seule » se lit à côté du tas. */
  readonly yields: ReadonlyArray<{
    readonly resource: ResourceKey;
    readonly perHour: number;
    readonly to: 'stock' | 'heap';
    readonly alone?: true;
  }>;
  /** Le tas au pied à `now`, plafond, et dans combien de temps il est plein (`null` : déjà plein,
   *  ou qui ne grandit pas). */
  readonly heap: {
    readonly resource: ResourceKey;
    readonly amount: number;
    readonly cap: number;
    readonly share: number;
    readonly full: boolean;
    readonly stoppedSince: number | null;
    readonly fullInMs: number | null;
  } | null;
  /** Ce que l'entrepôt tient, tous niveaux ensemble. */
  readonly storage: number | null;
  /** L'accélération du QG, du Centre de recherche, des sites de projection : « −20 % de durée ». */
  readonly levelGain: number | null;
  /** Le lot en cours de la chaîne, si ce site en est le seul. */
  readonly lot: { readonly produced: number; readonly ordered: number } | null;
  readonly listening: {
    readonly radiusKm: number;
    readonly coalPerHour: number;
    readonly silent: boolean;
  } | null;
  /** Le niveau suivant, `null` au plafond. `gain` : ce que ce niveau ajoute. */
  readonly next: {
    readonly level: number;
    readonly cost: Cost;
    readonly minutes: number;
    readonly gain:
      | { readonly kind: 'perHour'; readonly resource: ResourceKey; readonly amount: number }
      | { readonly kind: 'speed'; readonly percent: number }
      | { readonly kind: 'storage'; readonly amount: number }
      | null;
  } | null;
  /** L'ordre d'élever : `null` d'un joueur défait, qui lit sans agir ; sinon ce qui le retient. */
  readonly raise: { readonly hold: UpgradeHold | null } | null;
  /** Le chantier en cours sur ce bâtiment (une élévation), son reste et son rang en file. */
  readonly work: {
    readonly rank: number;
    readonly minutesLeft: number | null;
    readonly frozen: boolean;
  } | null;
};

const SHEETED: ReadonlySet<BuildingKey> = new Set([
  'hq',
  'farm',
  'mine',
  'oilWell',
  'arsenal',
  'warehouse',
  'listening',
]);

/** **Relié ou hors réseau**, la lecture de l'affiche et de la fiche. Rien n'est dit plutôt qu'un
 *  « relié » supposé. */
export function networkOf(
  view: PlayerView,
  building: Pick<Building, 'key' | 'regionId'>,
): 'linked' | 'unlinked' | null {
  if (!produces(building.key)) return null;
  const linked = view.me.regions.find((region) => region.id === building.regionId)?.linked;
  return linked === undefined ? null : linked ? 'linked' : 'unlinked';
}

/** **Le lot de la chaîne**, lu sur un site que s'il en est le seul : il est celui de la chaîne. */
export function lotOf(
  view: PlayerView,
  building: Pick<Building, 'key' | 'level'>,
): { readonly produced: number; readonly ordered: number } | null {
  if (!produces(building.key)) return null;
  const chain = view.me.chains.find((candidate) => candidate.by === building.key);
  const order = chain?.level === building.level ? chain.order : null;
  return order !== null && order !== undefined && order.produced < order.ordered ? order : null;
}

/**
 * **La fiche d'un de mes bâtiments** (#673), jumelle cliquable de `buildingPoster` : elle lit les
 * mêmes choses (réseau, lot, tas, intégrité) par les mêmes fonctions et y ajoute le niveau suivant
 * et son refus (`upgradeHold`, plafond compris). `null` en Blitz, d'un bâtiment que la vue ne sert
 * pas, ou d'une famille sans fiche (caserne, port, aérodrome, Centre de recherche).
 */
export function buildingSheetOf(
  view: PlayerView,
  buildingId: string,
  now: number,
): BuildingSheet | null {
  if (view.mode === 'blitz') return null;
  const built = view.me.buildings.find((candidate) => candidate.id === buildingId);
  if (built === undefined || !SHEETED.has(canonicalBuildingKey(built.key))) return null;
  const { key, level } = built;
  const family = canonicalBuildingKey(key);
  const site = view.me.extraction.find((candidate) => candidate.buildingId === built.id);
  const chain = view.me.chains.find((candidate) => candidate.by === key);
  const regionName = view.me.regions.find((region) => region.id === built.regionId)?.name ?? '';

  const yields: BuildingSheet['yields'][number][] = [];
  let perLevel: { resource: ResourceKey; amount: number } | null = null;
  if (site !== undefined && site.deposit !== null) {
    const resource = YIELD_OF[site.deposit];
    if (site.nationalPerHour > 0)
      yields.push({
        resource,
        perHour: site.nationalPerHour,
        to: 'stock',
        ...(built.foundationMark === true && site.heapPerHour > 0 ? { alone: true as const } : {}),
      });
    if (site.heapPerHour > 0) yields.push({ resource, perHour: site.heapPerHour, to: 'heap' });
    perLevel = { resource, amount: EXTRACTION_PER_HOUR[site.deposit] };
  } else if (site === undefined && chain !== undefined && chain.level > 0) {
    yields.push({
      resource: chain.output,
      perHour: (chain.perHour * level) / chain.level,
      to: 'stock',
    });
    perLevel = { resource: chain.output, amount: chain.nominalPerHour / chain.level };
  }

  const mark = heapMarkOf(built, view.me.extraction, view.loadedAt);
  const reading = mark === null || mark.cap === 0 ? null : heapReadingOf(mark, now);
  const hold = upgradeHold(built, view, now);
  const queued = queuedAt(view, built.point);

  return {
    id: built.id,
    key,
    name: built.name,
    regionName,
    level,
    network: networkOf(view, built),
    integrity:
      built.integrity !== undefined && built.restoresAt !== undefined
        ? { state: built.integrity, restoresAt: built.restoresAt }
        : null,
    captured: built.captured === true,
    yields,
    heap:
      mark === null || reading === null
        ? null
        : {
            resource: mark.resource,
            amount: reading.amount,
            cap: reading.cap,
            share: reading.share,
            full: reading.full,
            stoppedSince: reading.stoppedSince,
            fullInMs: heapFullIn(mark, now),
          },
    storage: family === 'warehouse' ? STORAGE_CAP_PER_LEVEL * level : null,
    levelGain: speedsUp(key) ? levelGain(level) : null,
    lot: lotOf(view, built),
    listening:
      family === 'listening'
        ? {
            radiusKm: LISTENING_STATION_RADIUS_KM,
            coalPerHour: LISTENING_COAL_PER_HOUR,
            silent: view.me.upkeep.listeningSilent,
          }
        : null,
    next: atMaxHqLevel(key, level)
      ? null
      : {
          level: level + 1,
          cost: built.nextLevelCost,
          minutes: built.nextLevelMinutes,
          gain: speedsUp(key)
            ? { kind: 'speed', percent: levelGain(level + 1) }
            : family === 'warehouse'
              ? { kind: 'storage', amount: STORAGE_CAP_PER_LEVEL }
              : perLevel === null
                ? null
                : { kind: 'perHour', ...perLevel },
        },
    raise: view.me.defeated ? null : { hold },
    work:
      queued === null
        ? null
        : {
            rank: queued.rank,
            minutesLeft:
              queued.entry.minutesLeft === undefined
                ? null
                : workMinutesLeft(
                    { minutesLeft: queued.entry.minutesLeft, frozen: queued.entry.frozen },
                    view.loadedAt,
                    now,
                  ),
            frozen: queued.entry.frozen === true,
          },
  };
}
