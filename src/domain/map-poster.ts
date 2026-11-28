import { pileSupplies } from './supplies';
import { cardName, fr, stackLabel } from '@/i18n/fr';
import { researchProgressOf, searcherOf } from './research';
import { incomePerMinute } from './blitz';
import { siteRiseAt, withoutHqOf, type WorkSite } from './construction';
import type { BuildingKey } from './ids';
import { capturingAt } from './capture';
import { captureSaid } from './capture-said';
import { asClockTime, asDatedClock, asDuration, reloadClock } from './duration';
import { produces } from './economy';
import { loadingUntilOf } from './loading';
import { arcProgressAt } from './arc-timing';
import type { MapLabel } from './labels';
import { pileSheet, type SheetLine } from './pile-pieces';
import { buildingStatsOf, pileStatsOf, type StatRow } from './stat-sheet';
import type { ArcDestination, CargoView, Composition, PlayerView, TroopView } from './player-view';
import { surveyedAt } from './survey-ink';
import { marchingTroopIds, stationKeyOf, troopsAt } from './troops';

type PosterLine =
  | { readonly kind: 'row'; readonly label: string; readonly value: string }
  | {
      readonly kind: 'chip';
      readonly label: string;
      readonly chip: string;
      readonly tone: 'ok' | 'cut';
    }
  /** `tone` : le cap d'une flotte (#449), libre à l'encre de l'arc ou tenu à l'encre d'alarme. */
  | { readonly kind: 'text'; readonly text: string; readonly tone?: 'free' | 'alarm' };

/**
 * **What the hovered piece says of itself** (table d'état-major) — the press card that stands
 * over it while the pointer does. Read off the label and the `PlayerView`, never more: an enemy
 * label has neither type nor stack, so its poster cannot print them by distraction.
 */
export type Poster = {
  readonly eyebrow: string;
  readonly title: string;
  /** Un relevé n'est pas su à l'instant : la carte se lit délavée. */
  readonly washed: boolean;
  readonly lines: ReadonlyArray<PosterLine>;
  readonly bar: number | null;
  /** My expedition loading on site: when its presence ends (`loadingUntilOf`), its bar crawls. */
  readonly loading: number | null;
  readonly pile: {
    readonly lines: ReadonlyArray<SheetLine>;
    readonly cargo: ReadonlyArray<CargoView>;
  } | null;
  /** **Toutes les statistiques de la pièce** (#191), lues sur l'échelle du jeu : seulement pour
   *  ce qui est à moi. Une force relevée n'en a structurellement pas (brouillard). */
  readonly stats?: ReadonlyArray<StatRow> | null;
};

const plain = {
  washed: false,
  lines: [],
  bar: null,
  loading: null,
  pile: null,
} as const;

/**
 * **Une capture se lit aussi à l'affiche** (14/10) : sur le site qu'elle vise, chez ses deux
 * camps, et sur la pile qui le tient chez le capteur — « 63 % · fin vers 14:20 ».
 */
export function posterOf(label: MapLabel, view: PlayerView, now: number): Poster | null {
  const capture = captureOn(label, view);
  const poster = pieceOf(label, view, now);
  if (capture === null) return poster;
  const line: PosterLine = {
    kind: 'chip',
    label: fr.capture.stamp,
    chip: captureSaid(capture, now, 'gauge'),
    tone: capture.side === 'capturer' ? 'ok' : 'cut',
  };
  return poster === null
    ? { ...plain, eyebrow: fr.capture.stamp, title: natureOf(label), lines: [line] }
    : { ...poster, lines: [...poster.lines, line] };
}

function captureOn(label: MapLabel, view: PlayerView) {
  const line = label.lines.find((candidate) => candidate.role === 'capture');
  if (line !== undefined && line.role === 'capture') return line;
  const station = label.type === 'stack' ? label.station : null;
  if (station?.kind !== 'point') return null;
  return capturingAt(view.captures, station.lonLat) ?? null;
}

function pieceOf(label: MapLabel, view: PlayerView, now: number): Poster | null {
  if (label.type === 'stack' && label.station !== null) {
    const held = troopsAt(view.me, stationKeyOf(label.station), marchingTroopIds(view.arcs));
    if (held.length === 0) return null;
    const ids = new Set(held.map((troop) => troop.id));
    const mending = held.filter((troop) => troop.mending).length;
    return {
      ...plain,
      eyebrow: fr.troops.sheetKicker(
        held.length,
        held.some((troop) => troop.strength < troop.nominalStrength),
      ),
      title: natureOf(label),
      lines: [
        /** **Restée d'une Guerre éclair** (#451) : ce que la dépêche dit, sur l'affiche qui
         *  couvre le cartouche (`withStood`). */
        ...label.lines.flatMap((line): ReadonlyArray<PosterLine> =>
          line.role === 'alarm' || line.role === 'mention'
            ? [
                {
                  kind: 'text',
                  text: line.text,
                  ...(line.role === 'alarm' ? { tone: 'alarm' } : {}),
                },
              ]
            : [],
        ),
        ...refuelChip(held, now),
        ...waitingChips(held, now),
        ...(mending === 0
          ? []
          : [
              {
                kind: 'chip' as const,
                label: fr.blitz.mend,
                chip: fr.blitz.mending(mending),
                tone: 'ok' as const,
              },
            ]),
      ],
      pile: {
        lines: pileSheet(held),
        cargo: view.me.stationedCargo
          .filter((group) => group.troopIds.some((id) => ids.has(id)))
          .map((group) => group.cargo),
      },
      stats: pileStatsOf(view, held),
    };
  }
  if (label.works !== null && label.works.phase !== 'raising')
    return worksPoster(label.works, now, withoutHqOf(view));
  if (label.building !== null) return buildingPoster(label, label.building, view, now);
  if (label.installation?.neutral === true) {
    const { key } = label.installation;
    return {
      ...plain,
      eyebrow: fr.blitz.neutral,
      title: fr.buildings[key],
      lines: [...fundsLines(key), { kind: 'text', text: fr.blitz.unguarded }],
    };
  }
  if (label.objective !== null) {
    const { name, tier, depot, emptied } = label.objective;
    return {
      ...plain,
      eyebrow: fr.objectives.badgeKicker,
      title: name,
      lines: [
        { kind: 'text', text: tier },
        emptied
          ? { kind: 'text', text: fr.objectives.emptied }
          : { kind: 'row', label: fr.objectives.depot, value: depot },
      ],
    };
  }
  if (label.camp !== null) {
    const camp = view.camps.find((candidate) => candidate.id === label.camp?.id);
    if (camp === undefined) return null;
    return sighting(
      fr.posters.surveyed(asClockTime(surveyedAt(camp))),
      fr.posters.standing,
      [composition(camp.identification, now)],
      camp.identification.pierced,
    );
  }
  if (label.anchor.kind !== 'movementHead') return null;
  const arcId = label.anchor.arc;
  const arc = view.arcs.find((candidate) => candidate.id === arcId);
  switch (arc?.state) {
    case 'mine':
      return {
        ...plain,
        eyebrow: fr.posters.myMovement,
        title: stackLabel(arc.stack),
        lines: [
          {
            kind: 'row',
            label: fr.posters.route(arc.originLabel, arc.destinationLabel),
            value: asClockTime(arc.schedule.heldAt ?? arc.schedule.arrivesAt),
          },
          // Ce que le cartouche disait de plus — retenue, charge, mission — ne se perd pas.
          ...label.lines.flatMap((line) =>
            line.role === 'figures' || line.role === 'mention'
              ? [{ kind: 'text', text: line.text } as const]
              : line.role === 'free' || line.role === 'alarm'
                ? [{ kind: 'text', text: line.text, tone: line.role } as const]
                : [],
          ),
        ],
        bar: arcProgressAt(arc, now),
        loading: loadingUntilOf(arc),
      };
    case 'lastKnown':
      return sighting(
        fr.posters.surveyed(asClockTime(arc.lastSeenAt)),
        fr.posters.moving,
        [composition(arc.identification, now), ...ultraRow(arc.destination)],
        arc.identification.pierced,
      );
    case 'enemyDetected': {
      return sighting(
        fr.posters.surveyed(asClockTime(arc.since)),
        fr.posters.moving,
        [
          composition(arc.identification, now),
          {
            kind: 'row',
            label: fr.posters.estimatedArrival,
            value: fr.posters.estimatedTime(asClockTime(arc.arrivesAt)),
          },
          ...ultraRow(arc.destination),
          ...(arc.headingAtMe
            ? [
                {
                  kind: 'chip',
                  label: fr.posters.heading,
                  chip: fr.posters.headingAtMe,
                  tone: 'cut',
                } as const,
              ]
            : []),
        ],
        arc.identification.pierced,
      );
    }
    default:
      return null;
  }
}

/** **Ce qu'un Guet a lu** (ADR 0037 §5) : la pile en toutes lettres, jamais l'ordre ni la nation. */
export const compositionText = (known: Composition, now: number): string =>
  known.pierced
    ? fr.posters.pierced(
        stackLabel(known.stack),
        known.readAt === null ? null : asDatedClock(known.readAt, now),
      )
    : fr.posters.unknown;

/** **Ultra** (ADR 0047 §3) : où va la colonne qu'une station britannique a entendue. */
const ultraRow = (destination: ArcDestination | undefined): ReadonlyArray<PosterLine> =>
  destination === undefined
    ? []
    : [{ kind: 'row', label: fr.posters.ultraDestination, value: destination.label }];

const composition = (known: Composition, now: number): PosterLine => ({
  kind: 'text',
  text: compositionText(known, now),
});

function sighting(
  eyebrow: string,
  title: string,
  lines: ReadonlyArray<PosterLine>,
  pierced: boolean,
): Poster {
  // Une force relevée n'a aucune statistique de la pièce (brouillard) : elle renvoie à l'abaque,
  // qui range les types du jeu — ceux qu'un relevé percé nomme, et tous les autres.
  const toGunnery = {
    kind: 'text',
    text: pierced ? fr.stats.foggedPierced : fr.stats.toGunnery,
  } as const;
  return { ...plain, eyebrow, title, washed: true, lines: [...lines, toGunnery] };
}

/** **Bakou** : le prochain cran de plein de la pile, quand elle en reprend un hors de toute ancre. */
function refuelChip(held: ReadonlyArray<TroopView>, now: number): PosterLine[] {
  const refuelAt = pileSupplies(held)?.fuel?.refuelAt ?? null;
  return refuelAt === null
    ? []
    : [
        {
          kind: 'row',
          label: fr.supplies.fuel,
          value: `+1 · ${fr.supplies.refuelIn(refuelAt - now)}`,
        },
      ];
}

/** Ce que la pile attend, posée ou en garnison, à la seconde : la plus longue recharge (B19), et
 *  l'artillerie posée depuis moins que sa mise en batterie (B20). */
function waitingChips(held: ReadonlyArray<TroopView>, now: number): PosterLine[] {
  const reload = Math.max(0, ...held.map((troop) => (troop.reloadUntil ?? 0) - now));
  const emplacing = Math.max(0, ...held.map((troop) => (troop.emplacedAt ?? 0) - now));
  return [
    ...(reload > 0
      ? [
          {
            kind: 'chip' as const,
            label: fr.reload.label,
            chip: reloadClock(reload),
            tone: 'cut' as const,
          },
        ]
      : []),
    ...(emplacing > 0
      ? [
          {
            kind: 'chip' as const,
            label: fr.battery.label,
            chip: reloadClock(emplacing),
            tone: 'ok' as const,
          },
        ]
      : []),
  ];
}

function buildingPoster(
  label: MapLabel,
  building: NonNullable<MapLabel['building']>,
  view: PlayerView,
  now: number,
): Poster {
  const garrison = troopsAt(
    view.me,
    stationKeyOf({ kind: 'building', buildingId: building.id }),
    marchingTroopIds(view.arcs),
  );
  const lines: PosterLine[] = [
    ...(view.mode === 'blitz' ? fundsLines(building.key) : []),
    ...waitingChips(garrison, now),
  ];
  let bar: number | null = null;

  /** **Frappé** (ADR 0046 §7), à son propriétaire seul : l'état et l'heure où il en revient. */
  const standing = view.me.buildings.find((one) => one.id === building.id);
  if (standing?.integrity !== undefined && standing.restoresAt !== undefined)
    lines.push({
      kind: 'chip',
      label: fr.posters.state,
      chip: fr.posters.struck(standing.integrity, asClockTime(standing.restoresAt)),
      tone: 'cut',
    });

  if (produces(building.key)) {
    // Rien n'est dit plutôt qu'un « relié » supposé.
    const linked = view.me.regions.find((region) => region.id === building.regionId)?.linked;
    if (linked !== undefined)
      lines.push({
        kind: 'chip',
        label: fr.posters.network,
        chip: linked ? fr.posters.linked : fr.stamps.unlinkedBy(view.me.unlinkedShare),
        tone: linked ? 'ok' : 'cut',
      });
    // Le lot est celui de la chaîne, pas du site : il ne se lit sur un site que s'il en est le seul.
    const chain = view.me.chains.find((candidate) => candidate.by === building.key);
    const order = chain?.level === building.level ? chain.order : null;
    if (order !== null && order.produced < order.ordered) {
      lines.push({
        kind: 'row',
        label: fr.posters.lot,
        value: fr.posters.lotProgress(order.produced, order.ordered),
      });
      bar = order.produced / order.ordered;
    }
  }

  /** **La carte que cherche mon Centre de recherche** (#123) : son nom, ce qui lui reste, sa barre. */
  const research =
    searcherOf(view.me.buildings)?.id === building.id ? view.me.research.running : null;
  if (research !== null) {
    const { share, finishesAt } = researchProgressOf(research, now);
    lines.push({
      kind: 'row',
      label: fr.research.header,
      value: `${cardName(research.card)} · ${
        finishesAt === null
          ? fr.research.waiting
          : fr.research.left(asDuration((finishesAt - now) / 60_000))
      }`,
    });
    bar = share;
  }

  const works = label.works;
  if (works?.finishesAt != null) {
    lines.push(worksLeft(works, now, withoutHqOf(view)));
    bar = siteRiseAt(works, now);
  }

  return {
    ...plain,
    eyebrow: (works === null ? fr.posters.site : fr.posters.raisingSite)(building.regionName),
    title:
      works === null
        ? fr.posters.building(fr.buildings[building.key], building.level)
        : fr.posters.raising(fr.buildings[building.key], building.level, works.level),
    lines,
    bar,
    stats: buildingStatsOf(view, building),
  };
}

/** A site where nothing stands yet: its plan in the queue, or its first level rising. */
function worksPoster(works: WorkSite, now: number, fallen: boolean): Poster {
  const title = fr.posters.building(fr.buildings[works.key], works.level);
  if (works.finishesAt === null)
    return {
      ...plain,
      eyebrow: fr.posters.queuedSite(works.regionName),
      title,
      lines: [{ kind: 'text', text: fr.posters.queued(works.rank) }],
    };
  return {
    ...plain,
    eyebrow: fr.posters.worksSite(works.regionName),
    title,
    lines: [worksLeft(works, now, fallen)],
    bar: siteRiseAt(works, now),
  };
}

/** Ce qui reste au chantier : figé sous son QG désactivé (ADR 0046 §8) ou tombé (ADR 0048 §2),
 *  un reste dit et fixe. */
const worksLeft = (works: WorkSite, now: number, fallen: boolean): PosterLine =>
  works.frozenMinutesLeft === undefined
    ? left(works.finishesAt!, now)
    : { kind: 'text', text: fr.works.frozen(asDuration(works.frozenMinutesLeft), fallen) };

const left = (dueAt: number, now: number): PosterLine => ({
  kind: 'row',
  label: fr.posters.left,
  value: asDuration((dueAt - now) / 60_000),
});

const natureOf = (label: MapLabel): string =>
  label.lines.flatMap((line) => (line.role === 'nature' ? [line.text] : []))[0] ?? '';

/** **Ce qu'un site verse en Blitz** : une ville et le QG, chaque minute, à qui les tient. */
const fundsLines = (key: BuildingKey): ReadonlyArray<PosterLine> => {
  const income = incomePerMinute([key]);
  return income === 0
    ? []
    : [{ kind: 'row', label: fr.blitz.funds, value: fr.blitz.perMinute(income) }];
};
