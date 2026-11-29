import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { ResourceKey } from '@/domain/ids';
import type { PlayerView } from '@/domain/player-view';
import type { RecruitmentDue, UnderwayPlace } from '@/domain/underway';
import { entranceNow, useEntering } from '@/data/entrance';
import { ConsumptionTickets, MAX_TICKETS, pinToggled } from './ConsumptionTickets';
import { FootBar, FootContext, type Foot } from './foot';
import { NarrowBand } from './NarrowBand';
import { PinContext } from './ReserveCell';
import { SurfaceKey } from './SurfaceKey';
import { Reglette } from './Reglette';
import { SoleSurfaceProvider } from './sole-surface';
import { SurfaceColumn } from './SurfaceColumn';
import {
  BoardInsetsContext,
  ColumnCardContext,
  ColumnChipsContext,
  PlaceStripContext,
  useNarrowScreen,
  type BoardInsets,
} from './viewport';

export function Shell({
  view,
  telegraphUnread,
  todo,
  onShowBriefing,
  onResumeSteps = null,
  recruitments = [],
  onLocate = () => {},
  children,
}: {
  view: PlayerView;
  telegraphUnread: number;
  /** « À faire maintenant », que le plateau seul sait mener : au bureau le carré d'encre en tête
   *  de la colonne et sa carte, sous le seuil les lignes de la feuille du pied. */
  todo: ReactNode;
  /** L'aide-mémoire, que le dossier de la nation rouvre sous le seuil. */
  onShowBriefing: () => void;
  /** Reprendre les premiers pas repliés ou passés, depuis le dossier du téléphone. */
  onResumeSteps?: (() => void) | null;
  /** Les recrutements datés par l'atelier : au bureau, l'onglet de la réglette les lit avec le reste. */
  recruitments?: ReadonlyArray<RecruitmentDue>;
  /** Un clic sur une barre du tableau de marche recentre la carte. */
  onLocate?: (place: UnderwayPlace) => void;
  children: ReactNode;
}) {
  /** **La table plein écran** (décision de Pierre, 13/10) : la carte prend tout l'écran, et la
   *  réglette et la colonne se posent dessus, sans cadre noir. Sous le seuil, l'en-tête sur une
   *  ligne et la barre basse, dont la clé ouvre les surfaces (#179). */
  const narrow = useNarrowScreen();
  const board = useRef<HTMLElement>(null);
  const top = useRef<HTMLElement>(null);
  const side = useRef<HTMLElement>(null);
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const [card, setCard] = useState<HTMLElement | null>(null);
  const [chips, setChips] = useState<HTMLElement | null>(null);
  const [strip, setStrip] = useState<HTMLElement | null>(null);
  const insets = usePublishedEdges(board, top, side, bar, narrow, card, chips, strip);
  /** **Les registres épinglés**, du plus ancien au plus récent (#121) : un clic sur une réserve du
   *  bandeau en pose ou en décroche le ticket ; au-delà de trois, le plus ancien part. */
  const [pinned, setPinned] = useState<ReadonlyArray<ResourceKey>>([]);
  const togglePin = (resource: ResourceKey) =>
    setPinned((held) => pinToggled(held, resource, narrow ? 1 : MAX_TICKETS));
  const tickets = (
    <ConsumptionTickets view={view} pinned={pinned} narrow={narrow} onUnpin={togglePin} />
  );
  const foot: Foot = {
    key: <SurfaceKey view={view} telegraphUnread={telegraphUnread} todo={todo} />,
    claim: setBar,
  };
  /** **Le pincement est à la carte tant que le plateau est monté** (`.on-board`, `index.css`) : sur
   *  la racine du document et non sur ce cadre, parce que fenêtres et docks sont des portails. */
  useEffect(() => {
    document.documentElement.classList.add('on-board');
    return () => document.documentElement.classList.remove('on-board');
  }, []);

  if (narrow) {
    return (
      <SoleSurfaceProvider>
        <BoardInsetsContext.Provider value={insets}>
          {/* `clip` et non `hidden` : un cadre `hidden` reste un défileur qu'un focus peut faire
              glisser. */}
          <div className="board-frame flex h-full flex-col overflow-clip">
            <main ref={board} className="relative flex min-h-0 min-w-0 flex-1">
              <PinContext.Provider value={{ pinned, onPin: togglePin }}>
                <FootContext.Provider value={foot}>
                  {children}
                  <NarrowBand
                    view={view}
                    onShowBriefing={onShowBriefing}
                    onResumeSteps={onResumeSteps}
                    ref={top}
                  />
                  {tickets}
                  {/* La Mondiale n'a pas ici de barre : c'est le plateau personnel, qui reçoit la
                      clé par `FootContext`. La Blitz, sans plateau, a la sienne. */}
                  {view.mode === 'blitz' && <FootBar view={view} />}
                </FootContext.Provider>
              </PinContext.Provider>
            </main>
          </div>
        </BoardInsetsContext.Provider>
      </SoleSurfaceProvider>
    );
  }

  return (
    <BoardInsetsContext.Provider value={insets}>
      <div className="board-frame flex h-full overflow-hidden">
        <main ref={board} className="relative flex min-h-0 min-w-0 flex-1">
          <PinContext.Provider value={{ pinned, onPin: togglePin }}>
            <PlaceStripContext.Provider value={setStrip}>{children}</PlaceStripContext.Provider>
            <Reglette
              view={view}
              telegraphUnread={telegraphUnread}
              recruitments={recruitments}
              onLocate={onLocate}
              ref={top}
            />
            {tickets}
            <ColumnCardContext.Provider value={setCard}>
              <ColumnChipsContext.Provider value={setChips}>
                <SurfaceColumn todo={todo} ref={side} />
              </ColumnChipsContext.Provider>
            </ColumnCardContext.Provider>
          </PinContext.Provider>
        </main>
      </div>
    </BoardInsetsContext.Provider>
  );
}

const PUBLISHED_EDGES = [
  '--board-top',
  '--band-bottom',
  '--board-bottom',
  '--board-left',
  '--board-foot',
  '--board-right',
];

/**
 * **Les bords du plateau, publiés deux fois.** En pixels d'écran pour ce qui se pose en `fixed`
 * (`--board-top`, `--board-bottom`, `--board-left`) : feuilles et fenêtres se posent sous la
 * réglette et à droite de la colonne sans connaître leur taille, et au téléphone au-dessus de la
 * barre basse repliée (`--foot-bar`) et de la barre d'accueil. Et depuis le bord de la carte pour
 * ce qu'elle range au bord (`BoardInsets`) : la réglette, la colonne et la barre basse — telle
 * qu'elle est, repliée ou tirée — couvrent la carte, ils ne la poussent plus.
 * Mesurés et non calculés, parce que l'échelle d'interface, l'encoche et la barre d'accueil s'y
 * ajoutent chacune de son côté.
 */
export function usePublishedEdges(
  board: RefObject<HTMLElement | null>,
  top: RefObject<HTMLElement | null>,
  side: RefObject<HTMLElement | null>,
  foot: HTMLElement | null,
  narrow: boolean,
  card: HTMLElement | null = null,
  chips: HTMLElement | null = null,
  strip: HTMLElement | null = null,
): BoardInsets {
  const [insets, setInsets] = useState<BoardInsets>({ top: 0, right: 0, bottom: 0, left: 0 });
  const entering = useEntering();
  useEffect(() => {
    const root = document.documentElement.style;
    const publish = () => {
      // The HUD slides in at the end of the entrance (#752), and a sliding box is not an edge:
      // what was read under the veil stands, and this effect reads again once the passage is over.
      if (entranceNow()?.hud === 'entering') return;
      const map = board.current?.getBoundingClientRect();
      const band = top.current?.getBoundingClientRect();
      const column = side.current?.getBoundingClientRect();
      // The place strip hangs under the band (#721): sheets and windows start below it.
      const stripBottom = strip?.getBoundingClientRect().bottom ?? 0;
      const topEdge = Math.max(band?.bottom ?? 0, stripBottom);
      root.setProperty('--board-top', `${Math.round(topEdge)}px`);
      // The strip itself hangs from the band alone: from `--board-top` it would chase its own edge.
      root.setProperty('--band-bottom', `${Math.round(band?.bottom ?? 0)}px`);
      root.setProperty(
        '--board-bottom',
        narrow ? 'calc(var(--safe-bottom) + var(--foot-bar))' : '0px',
      );
      root.setProperty('--board-left', `${Math.round(column?.right ?? 0)}px`);
      const corner = foot?.getBoundingClientRect();
      // The unfolded « à faire » card stands out of the column's box (absolute, to its right):
      // it covers the board as much as the column does (#256).
      const covered = Math.max(column?.right ?? 0, card?.getBoundingClientRect().right ?? 0);
      const left = Math.round(column === undefined || map === undefined ? 0 : covered - map.left);
      const width = Math.round(
        column === undefined || map === undefined ? 0 : column.right - map.left,
      );
      // The map's buttons stand in the right corner with the column's square and margin: the
      // same width, measured once.
      // The « à faire » chips stand above the stock band: the map's foot is covered up to their top.
      const rowTop = chips?.getBoundingClientRect().top;
      const cardBox = card?.getBoundingClientRect();
      const columnLeft = Math.round(
        column === undefined || map === undefined ? 0 : column.right - map.left,
      );
      // Only the card's foot stands over the map's edge: above its top the column alone covers.
      const leftBelow =
        cardBox === undefined || map === undefined || left <= columnLeft
          ? undefined
          : { from: Math.round(cardBox.top - map.top), width: left, above: columnLeft };
      const next: BoardInsets = {
        top: Math.round(band === undefined || map === undefined ? 0 : topEdge - map.top),
        right: width,
        bottom: Math.round(
          Math.max(
            corner === undefined || map === undefined ? 0 : map.bottom - corner.top,
            rowTop === undefined || map === undefined ? 0 : map.bottom - rowTop,
          ),
        ),
        left,
        ...(leftBelow && { leftBelow }),
      };
      // Windows stop above what covers the map's foot and short of the map's buttons (interface
      // review, 29/11): one rule for every window, read from the same measure as the insets.
      root.setProperty('--board-foot', `${next.bottom}px`);
      root.setProperty('--board-right', `${next.right}px`);
      setInsets((held) =>
        held.top === next.top &&
        held.right === next.right &&
        held.bottom === next.bottom &&
        held.left === next.left &&
        held.leftBelow?.from === next.leftBelow?.from &&
        held.leftBelow?.width === next.leftBelow?.width &&
        held.leftBelow?.above === next.leftBelow?.above
          ? held
          : next,
      );
    };
    publish();
    const observer = new ResizeObserver(publish);
    for (const ref of [board, top, side]) if (ref.current) observer.observe(ref.current);
    if (foot) observer.observe(foot);
    if (card) observer.observe(card);
    if (chips) observer.observe(chips);
    if (strip) observer.observe(strip);
    window.addEventListener('resize', publish);
    // The row rides the personal board's band (`--mat-rise`, written on the root): it moves
    // without resizing, so its top is read again when that rise changes, once a frame.
    let queued = 0;
    let rise = root.getPropertyValue('--mat-rise');
    const rides = chips
      ? new MutationObserver(() => {
          const now = document.documentElement.style.getPropertyValue('--mat-rise');
          if (now === rise || queued !== 0) return;
          rise = now;
          queued = requestAnimationFrame(() => ((queued = 0), publish()));
        })
      : null;
    rides?.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    return () => {
      cancelAnimationFrame(queued);
      rides?.disconnect();
      observer.disconnect();
      window.removeEventListener('resize', publish);
    };
  }, [board, top, side, foot, narrow, card, chips, strip, entering]);
  // Withdrawn when the shell leaves, not between two readings: each reading writes them all.
  useEffect(
    () => () => {
      for (const edge of PUBLISHED_EDGES) document.documentElement.style.removeProperty(edge);
    },
    [],
  );
  return insets;
}
