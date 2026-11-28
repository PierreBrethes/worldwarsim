import { useLayoutEffect, useRef, useState } from 'react';
import { useMutation } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { RESEARCH_SPEC } from '../../../convex/constants';
import { cardName, fr } from '@/i18n/fr';
import { handleError } from '@/data/errors';
import type { Seat } from '@/data/session';
import { RESEARCH_CARDS, RESOURCES, type ResearchCard, type ResourceKey } from '@/domain/ids';
import { asDayAndTime, asLocalTime } from '@/domain/duration';
import { servedBuildings } from '@/domain/integrity';
import { currentStock, type PlayerView } from '@/domain/player-view';
import {
  RESEARCH_TREE,
  counterOf,
  countersOf,
  researchHaltOf,
  researchMs,
  researchProgressOf,
  researchRefusalOf,
  researchScheduleOf,
  researchUnqueueRefusalOf,
  searcherLevel,
  searcherOf,
} from '@/domain/research';
import { useClock } from '@/shell/clock';
import { notify } from '@/shell/notifications';
import { Price } from '@/shell/Price';
import { Stamp } from '@/shell/Stamp';
import { useNarrowScreen } from '@/shell/viewport';
import { BottomSheet } from '@/shell/BottomSheet';
import { FloatingWindow, type WindowProps, WindowHead } from './Window';
import { RazeButton } from './RazeButton';

/**
 * **Où chaque carte tient dans l'arbre** (maquette A, « l'éventail ») : sa colonne et sa
 * génération. Une mise en page, pas une règle : les « après » vivent dans `RESEARCH_TREE`, et les
 * traits se tirent d'eux. Les cartes de slot ont leur colonne, à part de l'industrie.
 */
const PLACE: Readonly<Record<ResearchCard, readonly [column: number, row: number]>> = {
  infantryMk2: [0, 0],
  artillery: [1, 0],
  armor: [0, 1],
  armorMk2: [0, 2],
  escort: [2, 0],
  carrier: [2, 1],
  aviation: [3, 0],
  bomber: [3, 1],
  airlift: [4, 1],
  syntheticOil: [5, 0],
  listening: [5, 1],
  transmissions1: [6, 0],
  transmissions2: [6, 1],
  transmissions3: [6, 2],
};

const HEADS: ReadonlyArray<{
  readonly label: string;
  /** Le nom qui tient au-dessus d'une carte, à côté de sa durée. */
  readonly short?: string;
  readonly from: number;
  readonly span: number;
}> = [
  { label: fr.research.branches.land, from: 0, span: 2 },
  { label: fr.research.branches.sea, from: 2, span: 1 },
  { label: fr.research.branches.air, from: 3, span: 2 },
  { label: fr.research.branches.industry, from: 5, span: 1 },
  { label: fr.research.transmissions, short: fr.research.transmissionsShort, from: 6, span: 1 },
];

const headOf = (card: ResearchCard) =>
  HEADS.find((head) => PLACE[card][0] >= head.from && PLACE[card][0] < head.from + head.span)!;

const HOUR = 3_600_000;

/** « 8 h » au barème, « 6 h 48 » une fois le Centre élevé. */
const durationOf = (ms: number) =>
  ms % HOUR === 0 ? fr.research.hours(ms / HOUR) : fr.research.time(ms);

const stocksOf = (view: PlayerView, now: number) =>
  Object.fromEntries(
    RESOURCES.map((key) => [key, currentStock(view.me.resources[key], view.loadedAt, now)]),
  ) as Record<ResourceKey, number>;

/**
 * **La fenêtre de l'arbre** (#123, maquette A « l'éventail », vue arbre) : le Centre de recherche
 * en tête, son poste et ce que donne son niveau en marge, l'arbre de haut en bas, une carte reliée
 * à celles qui viennent après elle. Chaque carte dit son état — acquise, en cours, à chercher, ou
 * ce qui lui manque — et se pose par son bouton ; le refus se dit avant le geste
 * (`researchRefusalOf`, celui du serveur). Au téléphone, une feuille où les branches s'empilent.
 */
export function ResearchWindow({
  view,
  seat,
  focused,
  onClose,
  ...windowProps
}: WindowProps & {
  view: PlayerView;
  seat: Seat;
  /** Le mât touché : le Centre qu'on rase est celui-là, jamais « le premier » de la liste. */
  focused?: string | undefined;
}) {
  const narrow = useNarrowScreen();
  const [tab, setTab] = useState<'post' | 'tree'>('post');
  const now = useClock(30_000);
  const start = useMutation(api.research.start);
  const dequeue = useMutation(api.research.dequeue);
  const level = searcherLevel(view.me.buildings);
  const center = searcherOf(view.me.buildings) ?? undefined;
  const razable = view.me.buildings.find(
    (building) => building.key === 'researchCenter' && building.id === focused,
  );
  const place = view.me.regions.find((region) => region.id === center?.regionId)?.name;
  const situation = {
    researched: view.me.research.researched,
    running: view.me.research.running?.card ?? null,
    queued: view.me.research.queue,
    centerLevel: level,
    halted: researchHaltOf(servedBuildings(view.me.buildings), now, view.me.hqFellAt),
    stocks: stocksOf(view, now),
  };
  const pose =
    view.me.defeated === true
      ? null
      : (card: ResearchCard) =>
          start({ ...seat, card }).then(
            () => notify(fr.research.started(cardName(card)), 'info'),
            (problem: unknown) => handleError(problem, (said) => notify(said)),
          );

  const remove =
    view.me.defeated === true
      ? null
      : (card: ResearchCard) =>
          dequeue({ ...seat, card }).then(
            () => notify(fr.research.removed(cardName(card)), 'info'),
            (problem: unknown) => handleError(problem, (said) => notify(said)),
          );

  const subtitle =
    center === undefined
      ? view.me.buildings.some((building) => building.key === 'researchCenter')
        ? fr.research.captured
        : fr.research.noCenter
      : fr.research.subtitle(place ?? center.regionId, center.level);

  const legend = (
    <div className="flex flex-wrap gap-x-[14px] gap-y-[6px] pt-[10px] text-[11px] text-[var(--ink-soft)]">
      <span>{fr.research.legendDone}</span>
      <span>{fr.research.legendAhead}</span>
      <span>{fr.research.legendHow}</span>
    </div>
  );
  const raze =
    razable === undefined ? null : (
      <RazeButton
        view={view}
        building={razable}
        region={view.me.regions.find((one) => one.id === razable.regionId)?.name}
        className="px-[10px] pb-[9px]"
      />
    );

  /** **Au téléphone, la fiche du Centre** (#587) : une feuille basse à deux onglets, « poste » et
   *  « arbre » — plus de fenêtre plein écran. */
  if (narrow)
    return (
      <BottomSheet
        title={fr.research.titlePhone}
        aside={
          <span className="min-w-0 flex-1 truncate text-[12px] text-[var(--ink-soft)] italic">
            {subtitle}
          </span>
        }
        onClose={onClose}
        initial="peek"
        hug
        keepsSelection
        pinned={
          <div
            role="tablist"
            className="grid h-[40px] grid-cols-2 border-b border-(color:--ink)/35"
          >
            {(['post', 'tree'] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`flex cursor-pointer items-center justify-center border-b-[3px] text-[10.5px] tracking-[.14em] uppercase ${
                  tab === id
                    ? 'border-[var(--ink)] font-bold text-[var(--ink)]'
                    : 'border-transparent font-semibold text-[var(--ink-soft)]'
                }`}
              >
                {fr.research.tabs[id]}
              </button>
            ))}
          </div>
        }
      >
        {tab === 'post' ? (
          <>
            <Margin view={view} level={level} now={now} narrow remove={remove} />
            {raze}
          </>
        ) : (
          <div className="px-[14px] pt-[10px] pb-[18px]">
            <Tree
              view={view}
              now={now}
              level={level}
              narrow
              refusalOf={(card) => researchRefusalOf(card, situation)}
              pose={pose}
            />
            {legend}
          </div>
        )}
      </BottomSheet>
    );

  return (
    <FloatingWindow name="research" onClose={onClose} {...windowProps} alignment="top" width={1270}>
      <div className="paper-grain flex min-h-0 w-full flex-1 flex-col border border-[var(--ink)] text-[var(--ink)]">
        <WindowHead
          title={
            <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {fr.research.title}
              <span className="font-(family-name:--font-text) text-[13px] font-normal text-[var(--ink-soft)] italic">
                {subtitle}
              </span>
            </span>
          }
          onClose={onClose}
        />
        <div className="grid min-h-0 flex-1 grid-cols-[170px_1fr]">
          <Margin view={view} level={level} now={now} narrow={false} remove={remove} />
          <main className="min-h-0 overflow-auto px-[14px] pt-[14px] pb-[18px]">
            <Tree
              view={view}
              now={now}
              level={level}
              narrow={false}
              refusalOf={(card) => researchRefusalOf(card, situation)}
              pose={pose}
            />
            {legend}
          </main>
        </div>
        {raze}
      </div>
    </FloatingWindow>
  );
}

/** **Le poste du Centre**, et ce que donne son niveau : la marge de la maquette. Une carte en
 *  attente se retire, ou dit pourquoi elle ne se retire pas — le refus que `research.dequeue`
 *  rendrait, lu à la même fonction (ADR 0015). */
export function Margin({
  view,
  level,
  now,
  narrow,
  remove,
}: {
  view: PlayerView;
  level: number | null;
  now: number;
  narrow: boolean;
  remove: ((card: ResearchCard) => Promise<void>) | null;
}) {
  const running = view.me.research.running;
  const progress = running === null ? null : researchProgressOf(running, now);
  const queue = view.me.research.queue;
  const ends = running === null ? [] : researchScheduleOf(running, queue, level, now);
  const levels = Array.from({ length: Math.max(3, (level ?? 1) + 2) }, (_, rank) => rank + 1);
  return (
    <aside
      className={`grid content-start gap-2 overflow-auto bg-[color-mix(in_srgb,var(--paper-pile)_45%,var(--paper))] p-[10px] ${
        narrow ? 'border-b border-[var(--ink)]' : 'border-r border-[var(--ink)]'
      }`}
    >
      {!narrow && <span className="eyebrow">{fr.research.benchesHeader}</span>}
      <div className="grid content-start gap-1 border-[1.5px] border-dashed border-(color:--ink)/45 p-[6px]">
        <span className="text-[9px] leading-[1.2] font-semibold tracking-[.16em] text-[var(--ink-soft)] uppercase">
          {fr.research.bench}
        </span>
        {running !== null && progress !== null ? (
          <>
            <b className="font-(family-name:--font-display) text-[13px] leading-[1.1] font-bold">
              {fr.research.names[running.card]}
            </b>
            <Bar share={progress.share} />
            <span
              className="text-[11px] leading-[1.25]"
              style={{
                color: progress.finishesAt === null ? 'var(--critical)' : 'var(--ink-soft)',
              }}
            >
              {progressText(progress, now, view)}
            </span>
          </>
        ) : (
          <span className="text-[11px] leading-[1.25] text-[var(--ink-soft)]">
            {level === null ? fr.research.benchNone : fr.research.benchFree}
          </span>
        )}
      </div>
      {queue.map((waiting, index) => {
        const refusal = researchUnqueueRefusalOf(waiting, {
          running: running?.card ?? null,
          queued: queue,
        });
        return (
          <div
            key={waiting}
            data-testid="research-waiting"
            className="grid content-start gap-[2px] border border-dashed border-(color:--ink)/45 p-[6px]"
          >
            <span className="text-[9px] leading-[1.2] font-semibold tracking-[.16em] text-[var(--ink-soft)] uppercase">
              {fr.research.waitingRank(index + 2)}
            </span>
            <b className="font-(family-name:--font-display) text-[12.5px] leading-[1.1] font-bold">
              {fr.research.names[waiting]}
            </b>
            <span className="text-[11px] leading-[1.25] text-[var(--ink-soft)]">
              {ends[index] == null
                ? fr.research.waiting
                : fr.research.expectedEnd(asDayAndTime(ends[index]))}
            </span>
            {remove !== null && refusal !== null && (
              <span className="text-[11px] leading-[1.25] text-[var(--critical)]">
                {(({ code, ...details }) => fr.errors[code](details))(refusal)}
              </span>
            )}
            {remove !== null && refusal === null && (
              <button
                type="button"
                title={fr.research.removeTitle(cardName(waiting))}
                onClick={() => void remove(waiting)}
                className="mt-[2px] cursor-pointer justify-self-start border border-[var(--ink)] bg-transparent px-[8px] py-[3px] text-[10px] font-semibold tracking-[.14em] text-[var(--ink)] uppercase hover:bg-(--ink)/10"
              >
                {fr.research.remove}
              </button>
            )}
          </div>
        );
      })}
      {!narrow && (
        <>
          <span className="text-[11px] leading-[1.3] text-[var(--ink-soft)]">
            {fr.research.benchMore}
          </span>
          <span className="eyebrow mt-1">{fr.research.levelHeader}</span>
          <ul className="m-0 grid gap-[2px] pl-[14px] text-[11.5px] leading-[1.35] text-[var(--ink-soft)]">
            {levels.map((rank) => (
              <li
                key={rank}
                className={rank === level ? 'font-semibold text-[var(--ink)]' : undefined}
              >
                {fr.common.levelSpeed(rank)}
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}

const progressText = (
  progress: { readonly share: number; readonly finishesAt: number | null },
  now: number,
  view: PlayerView,
) => {
  const percent = Math.round(progress.share * 100);
  if (progress.finishesAt !== null)
    return fr.research.running(percent, fr.research.time(progress.finishesAt - now));
  const halt = researchHaltOf(servedBuildings(view.me.buildings), now, view.me.hqFellAt);
  if (halt === 'hqFallen') return fr.research.waitingRaise(percent);
  /** **Son Centre désactivé** (ADR 0046 §8) : la carte attend son retour, à son heure. */
  const back = halt === 'researchCenter' ? searcherOf(view.me.buildings)?.restoresAt : undefined;
  return back === undefined
    ? fr.research.waitingAt(percent)
    : fr.research.waitingBack(percent, asLocalTime(back));
};

function Bar({ share }: { share: number }) {
  return (
    <span
      className="block h-[5px] bg-(--ink)/14 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_30%,transparent)]"
      data-testid="research-gauge"
    >
      <i className="block h-full bg-[var(--arc-mine)]" style={{ width: `${share * 100}%` }} />
    </span>
  );
}

type Refusal = ReturnType<typeof researchRefusalOf>;

/** A refusal that holds for every card alike (no Centre, a full queue, a fallen HQ): said once
 *  above the tree (#607), the cards only fall to half-tone. The others (a card first, a price)
 *  stay on their card. */
const sharedRefusal = (refusal: Refusal): boolean =>
  refusal?.code === 'RESEARCH_NEEDS_CENTER' ||
  refusal?.code === 'RESEARCH_FULL' ||
  refusal?.code === 'BUILDING_DISABLED' ||
  refusal?.code === 'HQ_FALLEN';

/**
 * **L'arbre, de haut en bas** : une grille où chaque carte tient sa place (`PLACE`), et par-dessus
 * les traits tirés de ses « après » — plein après une carte acquise, pointillé sinon. Au téléphone
 * les branches s'empilent, et un trait qui passerait d'une branche à l'autre se tait : la carte dit
 * ce qui lui manque en toutes lettres.
 */
function Tree({
  view,
  now,
  level,
  narrow,
  refusalOf,
  pose,
}: {
  view: PlayerView;
  now: number;
  level: number | null;
  narrow: boolean;
  refusalOf: (card: ResearchCard) => Refusal;
  pose: ((card: ResearchCard) => Promise<void>) | null;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [links, setLinks] = useState<
    ReadonlyArray<{ d: string; x: number; y: number; done: boolean }>
  >([]);
  const researched = view.me.research.researched;

  useLayoutEffect(() => {
    const box = wrap.current;
    if (box === null) return;
    const draw = () => {
      const origin = box.getBoundingClientRect();
      // The HUD is scaled: the rectangles are in screen pixels, the drawing in its own.
      const scale = box.offsetWidth > 0 ? origin.width / box.offsetWidth : 1;
      const rect = (card: ResearchCard) =>
        box.querySelector(`[data-research-card="${card}"]`)?.getBoundingClientRect();
      setLinks(
        RESEARCH_CARDS.flatMap((card) =>
          RESEARCH_TREE[card].after.flatMap((first) => {
            if (narrow && headOf(first) !== headOf(card)) return [];
            const from = rect(first);
            const to = rect(card);
            if (from === undefined || to === undefined) return [];
            const x1 = (from.left + from.width / 2 - origin.left) / scale;
            const y1 = (from.bottom - origin.top) / scale;
            const x2 = (to.left + to.width / 2 - origin.left) / scale;
            const y2 = (to.top - origin.top) / scale;
            const ym = y1 + Math.min(18, (y2 - y1) / 2);
            return [
              {
                d: `M${x1} ${y1}V${ym}H${x2}V${y2}`,
                x: x2,
                y: y2,
                done: researched.includes(first),
              },
            ];
          }),
        ),
      );
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(box);
    return () => observer.disconnect();
  }, [narrow, researched]);

  const card = (one: ResearchCard, style: React.CSSProperties) => (
    <ResearchCardView
      key={one}
      card={one}
      view={view}
      now={now}
      level={level}
      refusal={refusalOf(one)}
      pose={pose}
      style={style}
    />
  );

  const held = RESEARCH_CARDS.map(refusalOf).find(sharedRefusal);
  return (
    <div ref={wrap} className="relative">
      {held !== undefined && held !== null && (
        <p role="status" className="m-0 mb-[12px] text-[12px] font-semibold text-[var(--critical)]">
          {(({ code, ...details }) => fr.errors[code](details))(held)}
        </p>
      )}
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      >
        {links.map((link) => (
          <g key={link.d}>
            <path
              d={link.d}
              fill="none"
              stroke={link.done ? 'var(--ink)' : 'var(--ink-soft)'}
              strokeWidth={link.done ? 2 : 1.4}
              strokeDasharray={link.done ? undefined : '4 3'}
            />
            <circle cx={link.x} cy={link.y} r={2.5} fill="var(--ink)" />
          </g>
        ))}
      </svg>
      {narrow ? (
        <div className="grid gap-y-[18px]">
          {HEADS.map((head) => {
            const cards = RESEARCH_CARDS.filter((one) => headOf(one) === head);
            return (
              <section
                key={head.label}
                className="grid justify-center gap-x-[10px] gap-y-[26px]"
                style={{ gridTemplateColumns: `repeat(${head.span}, 138px)` }}
              >
                <BranchHead label={head.label} span={head.span} />
                {cards.map((one) =>
                  card(one, {
                    gridColumn: PLACE[one][0] - head.from + 1,
                    gridRow: PLACE[one][1] + 2,
                  }),
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div
          className="grid justify-start gap-x-[10px] gap-y-[22px]"
          style={{ gridTemplateColumns: 'repeat(7, minmax(100px, 1fr))' }}
        >
          {HEADS.map((head) => (
            <BranchHead key={head.label} label={head.label} span={head.span} from={head.from} />
          ))}
          {RESEARCH_CARDS.map((one) =>
            card(one, { gridColumn: PLACE[one][0] + 1, gridRow: PLACE[one][1] + 2 }),
          )}
        </div>
      )}
    </div>
  );
}

function BranchHead({ label, span, from }: { label: string; span: number; from?: number }) {
  return (
    <div
      className="border-b-2 border-[var(--ink)] pb-[5px] text-center text-[12px] leading-none font-bold tracking-[.2em] uppercase"
      style={{
        gridColumn: from === undefined ? `1 / span ${span}` : `${from + 1} / span ${span}`,
        gridRow: 1,
      }}
    >
      {label}
    </div>
  );
}

/** **Une carte de l'arbre**, dans l'un de ses quatre états. */
function ResearchCardView({
  card,
  view,
  now,
  level,
  refusal,
  pose,
  style,
}: {
  card: ResearchCard;
  view: PlayerView;
  now: number;
  level: number | null;
  refusal: Refusal;
  pose: ((card: ResearchCard) => Promise<void>) | null;
  style: React.CSSProperties;
}) {
  const researched = view.me.research.researched;
  const done = researched.includes(card);
  const running = view.me.research.running?.card === card ? view.me.research.running : null;
  const progress = running === null ? null : researchProgressOf(running, now);
  const rank = view.me.research.queue.indexOf(card);
  const inFile = (one: ResearchCard) =>
    view.me.research.running?.card === one || view.me.research.queue.includes(one);
  const missing = RESEARCH_TREE[card].after.filter(
    (first) => !researched.includes(first) && !inFile(first),
  );
  const locked = !done && running === null && rank < 0 && missing.length > 0;
  const busy = view.me.research.running !== null;
  const name = fr.research.names[card];
  const counter = counterOf(card);
  const counters = countersOf(card);
  const title = [
    counters.length > 0 && fr.research.counters(counters.map(cardName).join(fr.research.and)),
    counter !== null &&
      fr.research.counteredBy(
        'card' in counter ? cardName(counter.card) : fr.research.atStart(counter.start),
      ),
  ]
    .filter(Boolean)
    .join(' · ');
  const refusalText =
    refusal === null ||
    refusal.code === 'RESEARCH_AFTER' ||
    refusal.code === 'RESEARCH_DONE' ||
    refusal.code === 'RESEARCH_QUEUED' ||
    sharedRefusal(refusal)
      ? null
      : (({ code, ...details }) => fr.errors[code](details))(refusal);

  return (
    <article
      data-research-card={card}
      title={title || undefined}
      className={`relative z-[1] grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-[3px] border border-[var(--ink)] px-[7px] pt-[7px] pb-2 ${
        sharedRefusal(refusal) && !done && !locked && running === null && rank < 0
          ? 'bg-[var(--paper-hi)] opacity-60 shadow-[0_2px_0_var(--ink)]'
          : done
            ? 'bg-[var(--paper)] pb-6 shadow-[0_2px_0_var(--ink)]'
            : running !== null || rank >= 0
              ? 'bg-[var(--paper-hi)] shadow-[0_2px_0_var(--ink),0_0_0_2px_var(--arc-mine)]'
              : locked
                ? 'border-dashed bg-[color-mix(in_srgb,var(--paper-hi)_70%,var(--paper))]'
                : 'bg-[var(--paper-hi)] shadow-[0_2px_0_var(--ink)]'
      }`}
      style={style}
    >
      <span className="flex items-baseline justify-between gap-1">
        <span className="min-w-0 truncate text-[8.5px] leading-none font-semibold tracking-[.08em] text-[var(--ink-soft)] uppercase">
          {headOf(card).short ?? headOf(card).label}
        </span>
        <span className="shrink-0 font-(family-name:--font-mono) text-[9.5px] leading-none whitespace-nowrap text-[var(--ink-soft)]">
          {durationOf(running?.totalMs ?? researchMs(card, level ?? 1))}
        </span>
      </span>
      <h4 className="m-0 font-(family-name:--font-display) text-[13px] leading-[1.05] font-bold">
        {name}
      </h4>
      <span className="min-h-[2.4em] font-(family-name:--font-text) text-[11.5px] leading-[1.2] text-[var(--ink-soft)] italic">
        {fr.research.unlocks[card]}
      </span>
      <span className="grid gap-[3px] text-[10px] leading-[1.2] font-semibold tracking-[.04em]">
        {done ? (
          <span className="absolute right-[6px] bottom-[6px] [--stamp-ink:var(--valid)]">
            <Stamp label={fr.research.done} size="small" />
          </span>
        ) : progress !== null ? (
          <>
            <Bar share={progress.share} />
            <span style={progress.finishesAt === null ? { color: 'var(--critical)' } : undefined}>
              {progressText(progress, now, view)}
            </span>
          </>
        ) : rank >= 0 ? (
          <span className="text-[var(--ink-soft)]">{fr.research.inQueue(rank + 2)}</span>
        ) : locked ? (
          <span className="text-[var(--critical)]">
            {fr.research.missing(
              missing
                .map(
                  (first) =>
                    cardName(first) +
                    (view.me.research.running?.card === first ? fr.research.inProgress : ''),
                )
                .join(fr.research.and),
            )}
          </span>
        ) : (
          <>
            <Price
              costs={RESEARCH_SPEC[card].cost}
              size={10}
              lacking={refusal?.code === 'INSUFFICIENT_RESOURCE' ? refusal.resource : null}
            />
            {refusalText !== null ? (
              <span className="text-[var(--critical)]">{refusalText}</span>
            ) : (
              pose !== null &&
              refusal === null && (
                <button
                  type="button"
                  title={fr.research.searchTitle(
                    cardName(card),
                    durationOf(researchMs(card, level ?? 1)),
                  )}
                  onClick={() => void pose(card)}
                  className="mt-[2px] cursor-pointer justify-self-start border border-[var(--ink)] bg-[var(--ink)] px-[9px] py-[4px] text-[10px] font-semibold tracking-[.14em] text-[var(--paper)] uppercase hover:bg-[var(--ink-soft)]"
                >
                  {busy ? fr.research.enqueue : fr.research.search}
                </button>
              )
            )}
          </>
        )}
      </span>
    </article>
  );
}
