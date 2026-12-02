import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  depositSweep,
  SWEEP_MS,
  SWEEP_RANGE_KM,
  type SweepCandidate,
  type SweepHit,
} from '@/domain/deposit-sweep';
import { YIELD_OF } from '@/domain/economy';
import type { DepositKey } from '@/domain/ids';
import { ResourcePlate } from '@/emblems/Plate';
import { countryLabel, fr } from '@/i18n/fr';
import { useMapMotion } from '@/data/mapMotion';
import { MAT_LIFT_HUD, useBoardInsets } from '@/shell/viewport';
import type { MapEngine, SweepTag } from './engine';
import { WASH } from './engine/deposit-basins';

/** A sweep the board asked for: a new `nonce` is a new wave. */
export type SweepRequest = {
  readonly nonce: number;
  readonly species: DepositKey;
  readonly candidates: ReadonlyArray<SweepCandidate>;
};

/** How long each name stays on the map from the moment the front reaches its basin, and its fades
 *  in and out (maquette `radar.js`). @a-mesurer */
const TAG_MS = 12_000;
const FADE_IN_MS = 250;
const FADE_OUT_MS = 1200;
/** A card born while the front still runs stands this faded, to leave the wave readable under it;
 *  full once the wave ends or when the pointer is over it. @a-mesurer */
export const RUNNING_OPACITY = 0.35;

/** What a card shows: nothing before it is held or after it leaves, faded while the wave runs. */
export const cardOpacity = (held: boolean, running: boolean, hovered: boolean): number =>
  !held ? 0 : running && !hovered ? RUNNING_OPACITY : 1;
/** The card stands clear of the basin's rim, which is flattened north to south (maquette). */
const RIM_SHARE = 0.8;
const TAG_GAP_PX = 6;
const TAG_GAP_ABOVE_PX = 8;
/** An edge arrow keeps this much room under it above the band at the foot. */
const EDGE_ROOM_PX = 16;
const MARGIN_PX = 8;
/** An edge card stands this far behind its arrow's tip. */
const ARROW_PX = 18;
/** Two cards on the map keep this much paper between them. */
const CARD_GAP_PX = 4;

/**
 * **Ce que la sonde pose sur la carte** (#249, maquette `radar-gisements/choisie.html`) : l'onde
 * et l'éveil des bassins sont au moteur ; ici, le cartouche de chaque gisement atteint (espèce,
 * lieu, distance, cap, « hors de portée »), la flèche au bord de la carte quand il est hors champ,
 * et la dépêche quand l'onde n'en trouve aucun. Un clic y mène la caméra ; Échap efface tout.
 */
export function SweepOverlay({
  engine,
  sweep,
  onEnd,
  onStatus,
}: {
  engine: MapEngine | null;
  sweep: SweepRequest;
  onEnd: () => void;
  /** The line beside the button: the wave running, then what it found; `null` once gone. */
  onStatus?: ((status: string | null) => void) | undefined;
}) {
  const motion = useMapMotion();
  const still = motion !== 'full';
  const insets = useBoardInsets();
  const result = useMemo(() => {
    if (engine === null) return null;
    const from = engine.sweepOrigin();
    return { from, ...depositSweep(sweep.candidates, from) };
  }, [engine, sweep]);
  const [tags, setTags] = useState<ReadonlyArray<SweepTag> | null>(null);
  const [ran, setRan] = useState(still);
  /** Where each card stood at its last layout, in the map's pixels: a card gives way to those
   *  before it in the wave's order, which lay out first. */
  const boxes = useRef(new Map<string, Span>());

  useEffect(() => {
    if (engine === null || result === null) return;
    engine.onSweep = setTags;
    engine.sweepDeposits({
      from: result.from,
      species: sweep.species,
      targets: result.found.map((hit) => ({
        id: hit.deposit.id,
        lonLat: hit.deposit.lonLat,
        hitMs: hit.hitMs,
      })),
    });
    // The last name goes TAG_MS after its basin is reached; the dispatch, TAG_MS after the wave.
    const last = still
      ? 0
      : result.found.length === 0
        ? SWEEP_MS
        : Math.max(...result.found.map((hit) => hit.hitMs));
    const { species, found } = { species: sweep.species, found: result.found };
    const done = () =>
      onStatus?.(
        found.length === 0
          ? fr.sweep.noneShort(species, SWEEP_RANGE_KM)
          : fr.sweep.found(species, found.length),
      );
    const said = still
      ? []
      : found.map((hit, rank) =>
          setTimeout(() => onStatus?.(fr.sweep.running(species, rank + 1)), hit.hitMs),
        );
    if (still) done();
    else onStatus?.(fr.sweep.running(species, 0));
    const ran = setTimeout(
      () => {
        setRan(true);
        if (!still) done();
      },
      still ? 0 : SWEEP_MS,
    );
    const ended = setTimeout(onEnd, last + TAG_MS);
    return () => {
      clearTimeout(ran);
      clearTimeout(ended);
      said.forEach(clearTimeout);
      onStatus?.(null);
      engine.onSweep = undefined;
      engine.sweepDeposits(null);
    };
    // A new wave only for a new request: the end callback and the motion are read at launch; a
    // setting changed mid-wave applies to the next one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, result]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onEnd();
    };
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, [onEnd]);

  if (engine === null || result === null) return null;
  const goTo = (hit: SweepHit) => engine.journeyTo([], [hit.deposit.lonLat]);
  const placeOf = (hit: SweepHit) =>
    engine.regionAtLonLat(hit.deposit.lonLat)?.name ?? countryLabel(hit.deposit.country);
  return (
    <div className="pointer-events-none absolute inset-0 z-[var(--z-band)] overflow-hidden">
      {tags?.map((tag, rank) => {
        const hit = result.found.find((one) => one.deposit.id === tag.id);
        if (hit === undefined) return null;
        const place = placeOf(hit);
        const ahead = (tags ?? []).slice(0, rank);
        return (
          <SweepTagCard
            key={tag.id}
            tag={tag}
            cardsAhead={() => ahead.flatMap((one) => boxes.current.get(one.id) ?? [])}
            onPlaced={(box) => {
              if (box === null) boxes.current.delete(tag.id);
              else boxes.current.set(tag.id, box);
            }}
            hit={hit}
            place={place}
            still={still}
            running={!ran}
            bottomInset={insets.bottom}
            onGo={() => goTo(hit)}
          />
        );
      })}
      {ran && result.found.length === 0 && (
        <div
          role="status"
          style={{ bottom: noneBubbleBottom(insets.bottom) }}
          className="hud paper-grain float pointer-events-auto absolute left-1/2 max-w-[min(520px,calc(100%-28px))] -translate-x-1/2 border border-[var(--ink)] px-[14px] pt-[8px] pb-[10px] font-(family-name:--font-body) text-[var(--ink)]"
        >
          <p className="text-[10px] font-semibold tracking-[.16em] text-[var(--critical)] uppercase">
            {fr.sweep.dispatch}
          </p>
          <p className="mt-[3px] text-[14px] leading-[1.35]">
            {fr.sweep.none(sweep.species, SWEEP_RANGE_KM)}
            {result.nearest !== null && (
              <>
                {' '}
                {fr.sweep.nearest(placeOf(result.nearest), fr.sweep.km(result.nearest.km))}{' '}
                <button
                  type="button"
                  className="underline"
                  onClick={() => result.nearest !== null && goTo(result.nearest)}
                >
                  {fr.sweep.goThere}
                </button>
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Where the « aucun gisement » dispatch stands: 28 px over what covers the map's foot. `insets.bottom`
 * already reaches the top of the « à faire » chips, which ride the personal board's mat (#713), so
 * the mat's lift is not added to it: the greater of the two, as the other layers of the map do.
 */
export const noneBubbleBottom = (insetsBottom: number): string =>
  `calc(max(${insetsBottom}px, ${MAT_LIFT_HUD}) + 28px)`;

/** The cartouche, under its basin or at the edge of the map with an arrow pointing the way. */
function SweepTagCard({
  tag,
  cardsAhead,
  onPlaced,
  hit,
  place: where,
  still,
  running,
  bottomInset,
  onGo,
}: {
  tag: SweepTag;
  /** The boxes of the cards before this one, which it must not cover. */
  cardsAhead: () => ReadonlyArray<Span>;
  /** Where this card now stands, `null` once it has left the map. */
  onPlaced: (box: Span | null) => void;
  hit: SweepHit;
  place: string;
  still: boolean;
  /** The wave is still running: the card stands faded unless hovered. */
  running: boolean;
  bottomInset: number;
  onGo: () => void;
}) {
  const species = hit.deposit.deposit;
  // Told when the front reaches its basin, the card lives TAG_MS from its own mount.
  const [hovered, setHovered] = useState(false);
  const [phase, setPhase] = useState<'entering' | 'held' | 'leaving' | 'gone'>('entering');
  useEffect(() => {
    const held = requestAnimationFrame(() => setPhase('held'));
    const leaving = setTimeout(() => setPhase('leaving'), TAG_MS - FADE_OUT_MS);
    const gone = setTimeout(() => setPhase('gone'), TAG_MS);
    return () => {
      cancelAnimationFrame(held);
      clearTimeout(leaving);
      clearTimeout(gone);
    };
  }, []);
  // Under its basin, clear of its drawn rim (maquette `radar.js`), and kept inside the map: by an
  // edge it would be cut, and over the band at the foot it goes above the basin instead. An arrow
  // at the foot of the map rises above the band with its card.
  const card = useRef<HTMLButtonElement>(null);
  const [place, setPlace] = useState({ nudge: 0, dy: 0, lift: 0 });
  useLayoutEffect(() => {
    const node = card.current;
    const map = node?.offsetParent;
    if (phase === 'gone') {
      onPlaced(null);
      return;
    }
    if (!node || !(map instanceof HTMLElement)) return;
    const box = map.getBoundingClientRect();
    const covered = Math.max(
      bottomInset,
      pixelsOf('--mat-rise') - (window.innerHeight - box.bottom),
    );
    const floor = box.height - covered - MARGIN_PX;
    if (tag.off) {
      const lift = Math.max(0, tag.y + EDGE_ROOM_PX - floor);
      const buttons = buttonsOn(map, box);
      const span = edgeSpan(tag, lift, node);
      const nudge = buttons === null ? 0 : clearOf(span, buttons);
      // An edge card keeps its height, and so its arrow's bearing: those after it give way.
      onPlaced({ ...span, left: span.left + nudge, right: span.right + nudge });
      return setPlace({ nudge, dy: 0, lift });
    }
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const left = tag.x - width / 2;
    const below = tag.radius * RIM_SHARE + TAG_GAP_PX;
    const above = -(tag.radius * RIM_SHARE + TAG_GAP_ABOVE_PX + height);
    const nudge =
      Math.max(0, MARGIN_PX - left) + Math.min(0, map.clientWidth - MARGIN_PX - left - width);
    // A basin under the band itself keeps its card just above the band.
    const dy = tag.y + below + height <= floor ? below : Math.min(above, floor - height - tag.y);
    const top = tag.y + dy;
    const span = { left: left + nudge, right: left + nudge + width, top, bottom: top + height };
    const shift = givenWay(span, cardsAhead(), floor);
    onPlaced({ ...span, top: span.top + shift, bottom: span.bottom + shift });
    setPlace({ nudge, dy: dy + shift, lift: 0 });
    // The cards ahead are read at each layout; a card is laid out again whenever the map moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tag, bottomInset, phase === 'gone']);
  // Its box leaves with it; the call only deletes by this card's id, the first one does.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => onPlaced(null), []);
  const cos = Math.cos(tag.angle);
  const sin = Math.sin(tag.angle);
  // At the edge the card stands behind the arrow's tip, towards the middle of the map.
  const sideways = Math.abs(cos) > Math.abs(sin);
  const anchor = !tag.off
    ? `translate(calc(-50% + ${place.nudge}px), ${place.dy}px)`
    : sideways
      ? `translate(${cos > 0 ? `calc(-100% - ${ARROW_PX}px)` : `${ARROW_PX}px`}, -50%)`
      : `translate(-50%, ${sin > 0 ? `calc(-100% - ${ARROW_PX}px)` : `${ARROW_PX}px`})`;
  if (phase === 'gone') return null;
  const fade = {
    opacity: cardOpacity(phase === 'held', running, hovered),
    transition: still
      ? 'none'
      : `opacity ${phase === 'leaving' ? FADE_OUT_MS : FADE_IN_MS}ms linear`,
  };
  return (
    <>
      {tag.off && (
        <span
          aria-hidden
          className="absolute h-0 w-0"
          style={{
            left: tag.x + place.nudge,
            top: tag.y - place.lift,
            transform: `rotate(${tag.angle}rad)`,
            ...fade,
          }}
        >
          <span className="absolute top-[-0.75px] left-[-26px] w-[16px] border-t-[1.5px] border-[var(--ink)]" />
          <span className="absolute top-[-7px] left-[-12px] border-y-[7px] border-l-[12px] border-y-transparent border-l-[var(--ink)]" />
        </span>
      )}
      <button
        ref={card}
        type="button"
        title={fr.sweep.goTo(species, where)}
        onClick={onGo}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        className="group pointer-events-auto absolute w-max border border-(color:--ink)/60 bg-[rgb(241_232_210/95%)] px-[8px] pt-[3px] pb-[4px] text-left font-(family-name:--font-body) text-[var(--ink)] shadow-[0_4px_10px_rgb(20_14_6/25%)]"
        style={{
          left: tag.off ? tag.x + place.nudge : tag.x,
          top: tag.y - place.lift,
          transform: anchor,
          borderTop: `3px solid ${WASH[species]}`,
          ...fade,
        }}
      >
        <span className="flex items-center gap-[5px] text-[12.5px] font-semibold whitespace-nowrap">
          {!tag.off && <ResourcePlate resource={YIELD_OF[species]} height={15} boxed={false} />}
          <span className="group-hover:underline">
            {fr.sweep.species(species)} · {where}
          </span>
        </span>
        <span className="block font-(family-name:--font-mono) text-[11.5px] whitespace-nowrap tabular-nums">
          {fr.sweep.km(hit.km)} <span className="text-[var(--ink-soft)]">·</span>{' '}
          {fr.sweep.heading(hit.bearing)}
        </span>
        {!hit.reached && (
          <span className="block font-(family-name:--font-display) text-[12px] text-[var(--critical)] italic">
            {fr.sweep.outOfReach}
          </span>
        )}
      </button>
    </>
  );
}

type Span = { left: number; right: number; top: number; bottom: number };

/** The box an edge card and its arrow take on the map, before any nudge, as `anchor` lays them. */
const edgeSpan = (tag: SweepTag, lift: number, node: HTMLElement): Span => {
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  const cos = Math.cos(tag.angle);
  const sin = Math.sin(tag.angle);
  const y = tag.y - lift;
  if (Math.abs(cos) > Math.abs(sin))
    return cos > 0
      ? {
          left: tag.x - width - ARROW_PX,
          right: tag.x,
          top: y - height / 2,
          bottom: y + height / 2,
        }
      : {
          left: tag.x,
          right: tag.x + width + ARROW_PX,
          top: y - height / 2,
          bottom: y + height / 2,
        };
  return sin > 0
    ? { left: tag.x - width / 2, right: tag.x + width / 2, top: y - height - ARROW_PX, bottom: y }
    : { left: tag.x - width / 2, right: tag.x + width / 2, top: y, bottom: y + height + ARROW_PX };
};

/**
 * How far left an edge card moves to leave the map buttons free: the buttons stand at the right
 * edge, where a deposit east of the view points. Moved sideways, the arrow keeps its height and so
 * its bearing. Both boxes in the map's pixels.
 */
export const clearOf = (span: Span, buttons: Span): number =>
  span.right > buttons.left - MARGIN_PX &&
  span.left < buttons.right + MARGIN_PX &&
  span.bottom > buttons.top - MARGIN_PX &&
  span.top < buttons.bottom + MARGIN_PX
    ? buttons.left - MARGIN_PX - span.right
    : 0;

const crosses = (one: Span, other: Span): boolean =>
  one.right + CARD_GAP_PX > other.left &&
  one.left < other.right + CARD_GAP_PX &&
  one.bottom + CARD_GAP_PX > other.top &&
  one.top < other.bottom + CARD_GAP_PX;

/** How far a card slides, down (`1`) or up (`-1`), past every card ahead it would cover. */
const slid = (span: Span, ahead: ReadonlyArray<Span>, way: 1 | -1): number => {
  let shift = 0;
  for (let tries = 0; tries <= ahead.length; tries++) {
    const moved = { ...span, top: span.top + shift, bottom: span.bottom + shift };
    const hit = ahead.find((other) => crosses(moved, other));
    if (hit === undefined) return shift;
    shift = way === 1 ? hit.bottom + CARD_GAP_PX - span.top : hit.top - CARD_GAP_PX - span.bottom;
  }
  return shift;
};

/**
 * **Deux bassins proches ne posent pas leurs cartouches l'un sur l'autre** : au zoom d'ouverture,
 * Calvados, Northamptonshire et Meurthe-et-Moselle se couvraient. Le cartouche venu plus tard
 * glisse sous ceux qui le précèdent, ou au-dessus quand la bande du pied l'arrête. Boîtes et
 * plancher en pixels de la carte ; rend le décalage vertical.
 */
export const givenWay = (span: Span, ahead: ReadonlyArray<Span>, floor: number): number => {
  const down = slid(span, ahead, 1);
  return span.bottom + down <= floor ? down : slid(span, ahead, -1);
};

/** The map buttons' box in the map's pixels, `null` when they are not on the board. */
const buttonsOn = (map: HTMLElement, box: DOMRect): Span | null => {
  const column = map.ownerDocument.querySelector('[data-sweep-clear]')?.getBoundingClientRect();
  return column === undefined
    ? null
    : {
        left: column.left - box.left,
        right: column.right - box.left,
        top: column.top - box.top,
        bottom: column.bottom - box.top,
      };
};

/** A length the board publishes on the root in pixels, `0` when it is not there. */
const pixelsOf = (property: string): number =>
  Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(property)) || 0;
