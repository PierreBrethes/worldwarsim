import { useRouterState } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import {
  beginEntrance,
  dismissEntrance,
  holdEntrance,
  skipEntrance,
  useEntrance,
  type EntranceCard,
  type EntranceState,
} from '@/data/entrance';
import { fr } from '@/i18n/fr';

const BOARD = '/plateau';

/**
 * **One veil from the page the player leaves to the map** (#751). It sits beside the pages, not
 * in one: the lobby and the home are gone before the board is drawn, and four pieces each on its
 * own clock — the ceremony, a black loading screen, a curtain, a camera jump — is what a veil
 * owned by a page left behind. The store keeps the passage (`data/entrance.ts`); this draws it.
 */
export function EntranceVeil() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const entrance = useEntrance();
  /**
   * **The board's address reached with no passage under way** — a reload, a link, a notification —
   * is covered from its first image, before the paint: the board would show its loading under
   * nothing. Any other page reached ends the passage: its board will not come (an error's way
   * out, a seat the server dropped), or the page that began it was left before the veil covered
   * it (the browser's Back) and nobody is pulled to a board they left. A page begins its passage
   * after this effect — in an effect of its own, at a click — so a passage met here is never the
   * page's own.
   */
  useLayoutEffect(() => {
    if (pathname === BOARD) beginEntrance({ kind: 'direct' });
    else dismissEntrance();
  }, [pathname]);
  return entrance === null ? null : <Veil entrance={entrance} />;
}

/**
 * **The veil waits for a part of the board that is still loading**: mounted as that part's
 * fallback, it holds the passage until the part takes its place. The passage bounds the wait.
 */
export function HoldEntrance() {
  useEffect(() => holdEntrance(), []);
  return null;
}

/** The ceremony's own cues, from its start: the flash and its black, then the title. The seal is
 *  there from the first image. */
const CUES = [
  { cue: 2, at: 900 },
  { cue: 3, at: 1550 },
] as const;

/** A board that is not there this long after the veil covered says it is being prepared. */
const LATE_MS = 4000;

function Veil({ entrance }: { entrance: EntranceState }) {
  const { card, phase, skipped } = entrance;
  const launch = card.kind === 'launch';
  const [cue, setCue] = useState(1);
  useEffect(() => {
    if (!launch) return;
    const timers = CUES.map(({ cue: next, at }) => setTimeout(() => setCue(next), at));
    return () => timers.forEach(clearTimeout);
  }, [launch]);

  const held = phase === 'held';
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setLate(true), LATE_MS);
    return () => clearTimeout(timer);
  }, [held]);

  const lifted = phase === 'lifting' || phase === 'shown';
  /** « passer » is the launch's: before the lift it skips the ceremony, after it the descent. */
  const skippable =
    launch && !skipped && entrance.hud === 'held' && (!lifted || entrance.shot !== null);
  return (
    <div
      className="entrance"
      data-kind={card.kind}
      data-phase={phase}
      data-cue={launch ? (skipped ? 3 : cue) : undefined}
      data-late={held && late ? true : undefined}
      style={{ '--lift': `${entrance.liftMs}ms` } as CSSProperties}
    >
      <div className="entrance-desk" />
      {card.kind === 'launch' && <Ceremony card={card} flash={cue === 2 && !skipped} />}
      {card.kind === 'resume' && <NationCard card={card} />}
      {card.kind === 'direct' && (
        <div className="entrance-card">
          <span role="status" className="eyebrow-dark">
            {fr.board.loading}
          </span>
        </div>
      )}
      {skippable && (
        <button type="button" className="entrance-skip" onClick={skipEntrance}>
          {fr.launchSequence.skip}
        </button>
      )}
    </div>
  );
}

/** The line a card says when its board is long to come: read out only once it shows. */
function Late() {
  return (
    <span role="status" className="entrance-late eyebrow-dark">
      {fr.board.loading}
    </span>
  );
}

/**
 * The launch is irreversible: it is watched, not clicked. The ceremony engraves this passage —
 * seal, magnesium flash, title — and decides nothing: the season is already launched server-side
 * when it starts. Its title is the wait: it holds until the map is drawn.
 */
function Ceremony({
  card,
  flash,
}: {
  card: Extract<EntranceCard, { kind: 'launch' }>;
  flash: boolean;
}) {
  return (
    <>
      <div className="entrance-vignette" aria-hidden />
      <div className="entrance-seal">
        <div className="entrance-seal-frame">
          <div className="entrance-seal-face">
            <b>{fr.launchSequence.order}</b>
            <span>{fr.launchSequence.sealed}</span>
          </div>
        </div>
      </div>
      {flash && <div className="entrance-flash" aria-hidden />}
      <div className="entrance-card">
        <span className="entrance-seed">{fr.launchSequence.seed}</span>
        <span className="entrance-rule" />
        <span className="entrance-name">{fr.launchSequence.season}</span>
        <span className="entrance-sum">
          {fr.launchSequence.summary(card.region, card.pace, card.players)}
        </span>
        <Late />
      </div>
    </>
  );
}

/** A resumed seat is named while its board comes: the home page's own words for it. */
function NationCard({ card }: { card: Extract<EntranceCard, { kind: 'resume' }> }) {
  return (
    <div className="entrance-card">
      {card.flag !== null && (
        <span className="entrance-flag" style={{ backgroundImage: card.flag }} aria-hidden />
      )}
      <span className="entrance-seed">{card.seed}</span>
      <span className="entrance-rule" />
      <span className="entrance-name">{card.name}</span>
      {card.sum !== null && <span className="entrance-sum">{card.sum}</span>}
      <Late />
    </div>
  );
}
