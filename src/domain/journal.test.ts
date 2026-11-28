import { describe, expect, it } from 'vitest';
import { combatsSince, isAlarm, journalDispatches, latestDispatchAt, withoutHeld } from './journal';
import { fr } from '@/i18n/fr';
import { asClockTime } from './duration';
import type { BuildingKey } from './ids';
import type { CombatReport, Notice } from './player-view';

/**
 * **Deux flux, une liste.** Les engagements disent les batailles, les notices disent tout le
 * reste ; la fusion se fait par l'heure et par rien d'autre — un journal trié par flux
 * raconterait deux histoires parallèles, alors que le joueur en lit une seule : la sienne, à
 * rebours.
 *
 * Et **le non-lu ne dépend que de `journalReadAt`** : pas d'indicateur par dépêche, parce que la
 * liste est reconstruite à chaque chargement et qu'un ensemble d'identifiants lus dériverait
 * d'elle à la première reformulation.
 */
const HOUR = 3_600_000;
const NOON = new Date(2026, 7, 17, 12, 0, 0).getTime();

const battle = (at: number): CombatReport => ({
  id: `engagement-${at}`,
  at,
  cause: 'arrival',
  side: 'attacker',
  won: true,
  hostCountry: 'ROU',
  point: { lon: 26, lat: 45 },
  outpostId: null,
  outpostDisabled: false,
  mine: { troops: 2, lost: 4, routed: 0, destroyed: 0 },
  theirs: { troops: 1, lost: 30, routed: 1, destroyed: 0 },
});

const finished = (at: number): Notice => ({
  kind: 'constructionFinished',
  at,
  building: 'barracks',
  regionName: 'Marne',
  level: 1,
});

describe('the journal', () => {
  /** « Localiser » recentres the map on `place`: a fight is where it was held, a notice is where
   *  the server said, and what happened nowhere points nowhere. */
  it('places each dispatch where it happened', () => {
    const placed = { ...finished(NOON - HOUR), place: { lon: 2.5, lat: 49.1 } };
    const dispatches = journalDispatches(
      [battle(NOON)],
      { concludedAt: NOON - 3 * HOUR, winnerNation: 'france' },
      [placed, finished(NOON - 2 * HOUR)],
    );

    expect(dispatches.map((dispatch) => dispatch.place)).toEqual([
      { lon: 26, lat: 45 },
      { lon: 2.5, lat: 49.1 },
      null,
      null,
    ]);
  });

  /** #324 : un combat en mer ne tient ni ne perd de terrain. */
  it('says waters, not ground, of a combat at sea', () => {
    const [held] = journalDispatches([{ ...battle(NOON), atSea: true }], null, []);
    const [lost] = journalDispatches([{ ...battle(NOON), atSea: true, won: false }], null, []);
    const [ashore] = journalDispatches([battle(NOON)], null, []);
    expect(held!.text).toContain(fr.replay.heldAtSea);
    expect(lost!.text).toContain(fr.replay.lostAtSea);
    expect(ashore!.text).toContain('terrain tenu');
  });

  it('tells a bombardment on both sides, with no riposte', () => {
    const shot = {
      ...battle(NOON),
      cause: 'bombardment' as const,
      mine: { troops: 1, lost: 0, routed: 0, destroyed: 0 },
      theirs: { troops: 1, lost: 30, routed: 0, destroyed: 0 },
    };
    const struck = {
      ...shot,
      side: 'defender' as const,
      won: false,
      mine: shot.theirs,
      theirs: shot.mine,
    };
    const [fired] = journalDispatches([shot], null, []);
    const [taken] = journalDispatches([struck], null, []);
    expect(fired!.text).toMatch(/^bombardement .* notre tir en abat 30, sans riposte possible$/);
    expect(taken!.text).toMatch(/^bombardés .* leur tir en abat 30, aucune riposte possible$/);
    expect(taken!.kind).toBe('attacked');
    const salvo = { ...struck, mine: { troops: 4, lost: 120, routed: 0, destroyed: 1 } };
    expect(journalDispatches([salvo], null, [])[0]!.text).toMatch(
      /^bombardés .* une salve venue d’on ne sait où touche 4 de nos troupes et en abat 120, aucune riposte possible · 1 détruite$/,
    );
  });

  it('names the nation and the roles faced at the fire, on both sides (F1)', () => {
    const fought: CombatReport = {
      ...battle(NOON),
      theirs: { troops: 3, lost: 30, routed: 0, destroyed: 0 },
      faced: {
        nation: 'germany',
        forces: [
          { role: 'armor', tier: 1, troops: 1, strength: 12, lost: 0, routed: 0, destroyed: 0 },
          { role: 'infantry', tier: 1, troops: 1, strength: 50, lost: 20, routed: 0, destroyed: 0 },
          { role: 'infantry', tier: 2, troops: 1, strength: 50, lost: 10, routed: 0, destroyed: 0 },
        ],
      },
    };
    const [said] = journalDispatches([fought], null, []);
    expect(said!.text).toContain(
      '2 contre 3 — en face, Allemagne : blindé ×1 (12 machines), infanterie ×2 (100 hommes)',
    );
    const [old] = journalDispatches([battle(NOON)], null, []);
    expect(old!.text).toContain('2 contre 1, ');
  });

  it('names the target of a bombardment to the gunner, and the gunner to nobody (F1)', () => {
    const shot: CombatReport = {
      ...battle(NOON),
      cause: 'bombardment',
      faced: {
        nation: 'ussr',
        forces: [
          { role: 'infantry', tier: 1, troops: 1, strength: 50, lost: 30, routed: 0, destroyed: 0 },
        ],
      },
    };
    const [fired] = journalDispatches([shot], null, []);
    expect(fired!.text).toContain('sur URSS : infanterie ×1 (50 hommes)');
  });

  it('merges the two streams by hour, newest first', () => {
    const dispatches = journalDispatches([battle(NOON - 2 * HOUR), battle(NOON)], null, [
      finished(NOON - HOUR),
      finished(NOON - 3 * HOUR),
    ]);

    expect(dispatches.map((dispatch) => dispatch.at)).toEqual([
      NOON,
      NOON - HOUR,
      NOON - 2 * HOUR,
      NOON - 3 * HOUR,
    ]);
  });

  it('reads unread off journalReadAt and nothing else', () => {
    const stream = [finished(NOON - 3 * HOUR), finished(NOON - HOUR)];

    const never = journalDispatches([battle(NOON)], null, stream);
    expect(never.every((dispatch) => dispatch.unread)).toBe(true);

    const midway = journalDispatches([battle(NOON)], null, stream, NOON - 2 * HOUR);
    expect(midway.map((dispatch) => dispatch.unread)).toEqual([true, true, false]);

    const caughtUp = journalDispatches([battle(NOON)], null, stream, NOON);
    expect(caughtUp.some((dispatch) => dispatch.unread)).toBe(false);
  });

  it('marks a finished construction, and only it, as built', () => {
    const [done, cancelled] = journalDispatches([], null, [
      finished(NOON),
      { kind: 'constructionCancelled', at: NOON - HOUR, building: 'barracks', regionName: 'Marne' },
    ]);
    expect(done!.built).toBe(true);
    expect(cancelled!.built).toBeUndefined();
  });

  it('words a cancelled outpost raise without throwing', () => {
    const [cancelled] = journalDispatches([], null, [
      { kind: 'constructionCancelled', at: NOON, building: 'outpost', regionName: 'Marne' },
    ]);
    expect(cancelled!.text).toContain(fr.garrison.raiseWork);
    expect(cancelled!.text).not.toContain('undefined');
  });

  /** L'heure de passage à la frontière est la seule qui regarde vers l'avant : c'est ce que la
   *  colonne « au réveil » lit, et elle lit `resolutionAt`, jamais le texte. */
  it('carries the hour a held column goes through, and only for that kind', () => {
    const stalled: Notice = {
      kind: 'movementStalled',
      at: NOON,
      hostCountry: 'RUS',
      resolvesAt: NOON + 5 * HOUR,
    };
    const [waking, built] = journalDispatches([], null, [stalled, finished(NOON - HOUR)]);

    expect(waking!.resolutionAt).not.toBeNull();
    expect(built!.resolutionAt).toBeNull();
  });

  /**
   * Le relevé ne porte ni type, ni composition, ni nation de la colonne — la notice ne les a pas
   * (`convex/validators.ts`), donc la phrase ne peut pas les dire. Le pays qu'elle nomme est
   * **celui d'où l'on a regardé**, et la phrase le dit.
   */
  it('words a sighting from the sentry, with a place and a heading', () => {
    const [sighted] = journalDispatches([], null, [
      {
        kind: 'movementSighted',
        at: NOON,
        hostCountry: 'FRA',
        headingDegrees: 45,
        detector: 'troop',
        detectorRegion: null,
      },
    ]);

    expect(sighted!.text).toContain('inconnue');
    expect(sighted!.text).toContain('guetteurs');
    expect(sighted!.text).toContain('NE');
  });

  /** La colonne bredouille : sans cette dépêche, la plus longue marche d'une saison se lit
   *  « rien à signaler ». */
  it('words the arrival that found nobody', () => {
    const [nothing] = journalDispatches([], null, [
      {
        kind: 'columnFoundNothing',
        at: NOON,
        movementType: 'attack',
        hostCountry: 'ROU',
        troops: 3,
      },
    ]);
    expect(nothing!.text).toContain('personne');
    expect(nothing!.severity).toBe('notable');
  });

  it('words the crate the column found gone, stamped bredouille (#279)', () => {
    const [gone] = journalDispatches([], null, [
      { kind: 'lootCrateGone', at: NOON, hostCountry: 'ROU', place: { lon: 26, lat: 45 } },
    ]);
    expect(gone).toMatchObject({
      kind: 'foundNothing',
      severity: 'notable',
      text: 'Caisse introuvable — Roumanie : la colonne rentre à vide.',
      place: { lon: 26, lat: 45 },
    });
  });

  /**
   * **Le trou d'affordance de la partie de contrôle** (retours du 11/09, ligne 5) : le joueur
   * venait saboter une mine, l'attaque est arrivée sur une région sans garnison, et la dépêche
   * lui a dit « n'a trouvé personne » — rien sur la mine, rien sur l'ordre qui l'atteint. Elle le
   * dit maintenant, et seulement pour ce qu'un ordre atteint : la même fonction que la rose lit.
   */
  it('names the surveyed installation the bredouille column is standing next to', () => {
    const dispatchOf = (installation?: BuildingKey) =>
      journalDispatches([], null, [
        {
          kind: 'columnFoundNothing',
          at: NOON,
          movementType: 'attack',
          hostCountry: 'ROU',
          troops: 3,
          ...(installation === undefined ? {} : { installation }),
        },
      ])[0]!;

    const mine = dispatchOf('mine');
    expect(mine.text).toContain('mine');
    expect(mine.text).toContain('saboter');

    const warehouse = dispatchOf('warehouse');
    expect(warehouse.text).toContain('piller');

    /** Une caserne ne se pille ni ne se sabote : la dépêche se tait plutôt que de promettre un
     *  ordre que la rose refuserait. */
    expect(dispatchOf('barracks').text).toBe(dispatchOf().text);
  });

  /**
   * **Une capitulation se lit comme une entrée en guerre, par l'autre bout** : la table change,
   * et le journal est le seul canal qui l'annonce. Le passage de commandement, lui, reste
   * routinier — le titre a changé de main, la guerre n'a pas bougé.
   */
  it('words a surrender loudly and the command it passes soberly', () => {
    const [surrendered, transferred] = journalDispatches([], null, [
      { kind: 'playerSurrendered', at: NOON, nation: 'ussr' },
      { kind: 'commandTransferred', at: NOON - HOUR, nation: 'germany' },
    ]);

    expect(surrendered!.text).toContain('CAPITULE');
    expect(surrendered!.text).toContain(fr.nations.ussr.toUpperCase());
    expect(surrendered!.severity).toBe('critical');
    expect(isAlarm(surrendered!.kind)).toBe(false);

    expect(transferred!.text).toContain(fr.nations.germany);
    expect(transferred!.text).toContain('direction de la partie');
    expect(transferred!.severity).toBe('routine');
  });

  it('tells the leader "Vous", the others the nation, and gives the day and hour', () => {
    const endsAt = NOON + 24 * HOUR;
    const notices = [
      { kind: 'raceStarted', at: NOON, leaderNation: 'france', endsAt },
      { kind: 'raceReminder', at: NOON + HOUR, leaderNation: 'france', endsAt, hoursLeft: 12 },
    ] as const;
    const [mineReminder, mineStarted] = journalDispatches([], null, notices, null, 'france');
    expect(mineStarted!.text).toContain('Vous tenez quatre points');
    expect(mineReminder!.text).toContain('Plus que 12 h');
    expect(mineReminder!.text).toContain('tenez vos quatre points');
    const [otherReminder, otherStarted] = journalDispatches([], null, notices, null, 'ussr');
    expect(otherStarted!.text).toContain(fr.nations.france);
    expect(otherStarted!.text).toContain('la saison est à lui');
    expect(otherReminder!.text).toContain(fr.nations.france);
  });

  /** Une notice écrite avant le tirage n'a pas de `keys` : elle nomme les sept d'alors. */
  it('names the first seven when the drawn notice carries no keys, and the drawn ones otherwise', () => {
    const [old] = journalDispatches([], null, [{ kind: 'pointsDrawn', at: NOON }]);
    expect(old!.text).toContain('Tanger');
    const [drawn] = journalDispatches([], null, [
      { kind: 'pointsDrawn', at: NOON, keys: ['baku', 'dakar'] },
    ]);
    expect(drawn!.text).toContain('Bakou et Dakar');
  });

  it('tells both sides of a depot burnt at Dakar', () => {
    const lost = { ammunition: 40, oil: 0, coal: 0 };
    const [mine, theirs] = journalDispatches([], null, [
      { kind: 'depotBurned', at: NOON, side: 'holder', country: 'BEL', lost },
      { kind: 'depotBurned', at: NOON, side: 'capturer', country: 'BEL', lost },
    ]);
    expect(mine!.kind).toBe('depotBurned');
    expect(mine!.text).toContain('brûlé plutôt que de passer');
    expect(theirs!.text).toContain('Dakar le garde');
  });

  it('tells the plundered holder of Dakar what the plunder left him', () => {
    const none = { food: 0, steel: 0, coal: 0, oil: 0, ammunition: 0 };
    const [line] = journalDispatches([], null, [
      {
        kind: 'sitePlundered',
        at: NOON,
        building: 'warehouse',
        regionName: 'Marne',
        taken: none,
        storageLost: none,
        spared: 600,
      },
    ]);
    expect(line!.text).toContain('Dakar le garde : 600');
  });

  /** **La course se lit par toute la table** (P2) : qui prend quel point, là où il est. */
  it('says who takes which strategic point, where it stands', () => {
    const [taken] = journalDispatches([], null, [
      {
        kind: 'pointTaken',
        at: NOON,
        key: 'narvik',
        nation: 'germany',
        place: { lon: 17.43, lat: 68.44 },
      },
    ]);
    expect(taken!.text).toBe(`${fr.nations.germany} prend Narvik.`);
    expect(taken!.place).toEqual({ lon: 17.43, lat: 68.44 });
    expect(taken!.point).toBeUndefined();
  });

  /** **L'ancien teneur** (#702) : la flamme du rejeu descend à son encre. Neutre se dit `null` ;
   *  une dépêche d'avant, qui ne l'a pas, n'en invente pas. */
  it('carries the former holder of a point, null when it was neutral, none when unknown', () => {
    const [fromUssr, fromNeutral, old] = journalDispatches([], null, [
      { kind: 'pointTaken', at: NOON, key: 'narvik', nation: 'germany', held: 4, former: 'ussr' },
      { kind: 'pointTaken', at: NOON, key: 'lisbon', nation: 'germany', held: 1, former: null },
      { kind: 'pointTaken', at: NOON, key: 'dakar', nation: 'germany', held: 2 },
    ]);
    expect(fromUssr!.point).toEqual({ key: 'narvik', nation: 'germany', held: 4, from: 'ussr' });
    expect(fromNeutral!.point).toEqual({ key: 'lisbon', nation: 'germany', held: 1, from: null });
    expect(old!.point).not.toHaveProperty('from');
  });

  /** **Le cachet des Sept** (#442) se lit sur la dépêche de la prise, et sur elle seule : la
   *  capture qu'une copie de Hong Kong rapporte est de la même sorte, sans cachet. */
  it('carries the point, its taker and his count for the seal, on a point taken only', () => {
    const [taken, captured] = journalDispatches([], null, [
      { kind: 'pointTaken', at: NOON, key: 'narvik', nation: 'germany', held: 4 },
      {
        kind: 'captureDispatch',
        at: NOON - HOUR,
        nation: 'germany',
        site: { kind: 'outpost', hostCountry: 'NOR', level: 1 },
        regionName: null,
      },
    ]);
    expect(taken!.point).toEqual({ key: 'narvik', nation: 'germany', held: 4 });
    expect(captured!.kind).toBe('pointTaken');
    expect(captured!.point).toBeUndefined();
  });

  /** En Mondiale, la chute d'un QG ne dissout rien : le reste passe aux irréguliers (M16), et
   *  toute la table l'apprend, puisque chacun peut le prendre. */
  it('says where a Mondiale elimination leaves the rest, to the parties and to the table', () => {
    const fall = { kind: 'playerEliminated', at: NOON, nation: 'ussr', irregulars: true } as const;
    const [aside] = journalDispatches([], null, [fall]);
    const [mine] = journalDispatches([], null, [{ ...fall, by: 'france' }]);

    expect(aside!.text).toContain('irréguliers');
    expect(mine!.text).toContain('irréguliers');
    expect(mine!.text).not.toContain('dissoutes');
  });

  /** La menace sur son QG dit ce que sa chute fait : en Mondiale une relève (ADR 0048), en Blitz
   *  l'élimination (B10). */
  it('tells the threat on his headquarters as a fall in the Mondiale, an elimination in the Blitz', () => {
    const threat = {
      kind: 'captureStarted',
      at: NOON,
      side: 'defender',
      site: { kind: 'building', building: 'hq', regionId: 'FRA-1' },
      regionName: 'Paris',
      completesAt: NOON + 3_600_000,
    } as const;
    const [mondiale] = journalDispatches([], null, [threat]);
    const [blitz] = journalDispatches([], null, [threat], null, null, 'blitz');
    expect(mondiale!.text).not.toMatch(/élimine/);
    expect(mondiale!.text).toMatch(/relève/);
    expect(blitz!.text).toMatch(/élimine/);
  });

  /** ADR 0048 §3 (#738) : la relève posée, et l'heure où elle s'ouvre, sol tenu ou non. */
  it('tells the raise, and its opening, held soil included', () => {
    const [raised] = journalDispatches([], null, [{ kind: 'hqRaised', at: NOON, nation: 'ussr' }]);
    const [open] = journalDispatches([], null, [{ kind: 'hqRaiseOpen', at: NOON }]);
    const [held] = journalDispatches([], null, [{ kind: 'hqRaiseOpen', at: NOON, homeHeld: true }]);
    expect(raised).toMatchObject({ kind: 'hqRaised', text: fr.journal.notices.hqRaised });
    expect(open!.text).toMatch(/région libre/);
    expect(held!.text).toMatch(/tenu par d’autres/);
  });

  /** **Un QG tombé en Mondiale** (ADR 0048) : critique, il n'élimine pas ; le tombé lit l'heure
   *  de sa relève, le preneur ce qu'il a pris, la table le fait seul. */
  it('tells a Mondiale fall: the hour of the raise to the fallen, the taker to the two sides', () => {
    const fall = { kind: 'hqFallen', at: NOON, nation: 'ussr' } as const;
    const raiseAt = NOON + 12 * 3_600_000;
    const [aside] = journalDispatches([], null, [fall]);
    const [taker] = journalDispatches([], null, [{ ...fall, by: 'france' }]);
    const [mine] = journalDispatches([], null, [{ ...fall, by: 'france', raiseAt }]);

    for (const one of [aside, taker, mine]) {
      expect(one).toMatchObject({ kind: 'hqFallen', severity: 'critical' });
      expect(one!.text).not.toMatch(/HORS DE COMBAT|irréguliers/);
    }
    expect(aside!.text).not.toMatch(/France/);
    expect(taker!.text).toMatch(/France/);
    expect(mine!.text).toMatch(/France/);
    const hour = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
    expect(mine!.text).toContain(hour.format(new Date(raiseAt)));
    expect(taker!.text).not.toContain(hour.format(new Date(raiseAt)));
  });
});

/**
 * **La sorte, à côté de la gravité et jamais déduite d'elle.** C'est ce que la marge du journal
 * tamponne (`shell/Stamp.tsx`), et c'est la seule chose qui sépare d'un coup d'œil un assaut mené
 * d'un assaut subi — deux nouvelles d'une même passe, de même gravité.
 */
describe('the sort a dispatch is stamped with', () => {
  it('splits the two faces of one pass, and only the suffered one is an alarm', () => {
    const [led] = journalDispatches([battle(NOON)], null);
    const [suffered] = journalDispatches([{ ...battle(NOON), side: 'defender' }], null);

    expect(led!.kind).toBe('assault');
    expect(suffered!.kind).toBe('attacked');
    expect(isAlarm(led!.kind)).toBe(false);
    expect(isAlarm(suffered!.kind)).toBe(true);
  });

  /** Les quatre encres rouges de la règle, et pas une cinquième : ce qu'on a subi, ce qu'on a
   *  perdu, ce qui a manqué en tirant, ce qu'on a vu passer. */
  it('reserves the red ink for the four sorts that ask for a decision now', () => {
    const alarms: ReadonlyArray<Notice> = [
      { kind: 'outpostDisabled', at: NOON, hostCountry: 'ROU' },
      { kind: 'firedDry', at: NOON, hostCountry: 'ROU' },
      {
        kind: 'movementSighted',
        at: NOON,
        hostCountry: 'ROU',
        headingDegrees: 90,
        detector: 'troop',
        detectorRegion: null,
      },
    ];
    for (const notice of alarms) {
      expect(isAlarm(journalDispatches([], null, [notice])[0]!.kind)).toBe(true);
    }

    const quiet: ReadonlyArray<Notice> = [
      finished(NOON),
      { kind: 'outpostFounded', at: NOON, hostCountry: 'ROU' },
      { kind: 'columnArrived', at: NOON, movementType: 'march', hostCountry: 'ROU', troops: 2 },
    ];
    for (const notice of quiet) {
      expect(isAlarm(journalDispatches([], null, [notice])[0]!.kind)).toBe(false);
    }
  });

  /** **Le journal ne dit plus de métier** (ADR 0037 §1) : « avant-poste », même sur une dépêche
   *  d'avant qui porte encore « relais ». */
  it('says an outpost, never its old trade, on the dispatches old and new', () => {
    const old = { kind: 'outpostFounded', at: NOON, hostCountry: 'ROU', specialization: 'relay' };
    const [founded] = journalDispatches([], null, [old as Notice]);
    expect(founded!.text).toMatch(/^Un avant-poste a été mis en chantier/);
    expect(founded!.text).not.toMatch(/relais/);
  });

  /** Une saison close se relit, elle ne se joue plus : elle n'exige plus rien de personne, donc
   *  pas d'encre rouge — c'est la limite de la règle, et elle se vérifie. */
  it('leaves the concluded season to the plain ink', () => {
    const [closed] = journalDispatches([], { concludedAt: NOON, winnerNation: 'france' });
    expect(closed!.kind).toBe('seasonConcluded');
    expect(isAlarm(closed!.kind)).toBe(false);
  });

  it('names who took the HQ to the two sides only (B10)', () => {
    const [aside] = journalDispatches([], null, [
      { kind: 'playerEliminated', at: NOON, nation: 'ussr' },
    ]);
    expect(aside!.text).not.toMatch(/France|vainqueur/);
    const [mine] = journalDispatches([], null, [
      { kind: 'playerEliminated', at: NOON, nation: 'ussr', by: 'france' },
    ]);
    expect(mine!.text).toMatch(/France/);
  });

  it('says why a Blitz ended, a draw included (B10, B11)', () => {
    const board = { target: 1, concludedAt: NOON, winnerNation: null, standings: [] };
    const [draw] = journalDispatches([], {
      ...board,
      verdict: { reason: 'draw', winnerNation: null, perMinute: 40 },
    });
    expect(draw!.text).toMatch(/égalité/);
    const [income] = journalDispatches([], {
      ...board,
      winnerNation: 'france',
      verdict: { reason: 'income', winnerNation: 'france', perMinute: 40 },
    });
    expect(income!.text).toMatch(/40 fonds par minute/);
  });

  /** Une Mondiale close à la main a déjà sa dépêche `seasonClosed` : pas de seconde ligne. */
  it('writes no closing line for a season closed by hand (#443)', () => {
    const closed = journalDispatches([], {
      concludedAt: NOON,
      winnerNation: null,
      verdict: { reason: 'closed', winnerNation: null, perMinute: null },
    });
    expect(closed).toEqual([]);
  });

  /** Chaque sorte a son mot : un tampon sans libellé serait un cadre vide dans la marge. */
  it('gives every sort a label of its own', () => {
    const labels = Object.values(fr.stamps.dispatches);
    expect(labels.every((label) => label.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('the combats a map toast announces', () => {
  const journal = journalDispatches([battle(NOON), battle(NOON + HOUR)], null, [
    finished(NOON + 2 * HOUR),
  ]);

  it('keeps out what the map opened with', () => {
    expect(combatsSince(journal, latestDispatchAt(journal))).toEqual([]);
  });

  it('takes the combats arrived since, and no other dispatch', () => {
    expect(combatsSince(journal, NOON).map((dispatch) => dispatch.at)).toEqual([NOON + HOUR]);
  });

  it('starts from nothing on an empty journal', () => {
    expect(latestDispatchAt([])).toBe(0);
  });
});

describe('a research card at its end', () => {
  it('is a notable dispatch that names the card and what it opens', () => {
    const [done] = journalDispatches([], null, [{ kind: 'researchDone', at: 1, card: 'armor' }]);
    expect(done).toMatchObject({ kind: 'research', severity: 'notable' });
    expect(done?.text).toContain('« Blindé »');
    expect(done?.text).toContain('le blindé MK1');
  });
});

describe('a tour crawling at half pace', () => {
  it('serves a notable supply dispatch naming the role', () => {
    const [crawling] = journalDispatches([], null, [
      { kind: 'tourCrawling', at: NOON, role: 'landTransport' },
    ] as unknown as ReadonlyArray<Notice>);
    expect(crawling).toMatchObject({ kind: 'supply', severity: 'notable' });
    expect(crawling?.text).toContain('Tournée au pas');
    expect(crawling?.text).toContain(fr.roles.landTransport.one);
  });
});

describe('a delivery dispatch carries what the depot took', () => {
  it('serves `delivered` for the pastilles, and only on a delivery', () => {
    const delivered = { ammunition: 40, oil: 0, coal: 5 };
    const notices = [
      {
        kind: 'supplyDelivered',
        at: NOON,
        hostCountry: 'BEL',
        delivered,
        kept: { ammunition: 0, oil: 0, coal: 0 },
        place: { lon: 4.35, lat: 50.85 },
      },
      { kind: 'tourWaiting', at: NOON - 1, role: 'landTransport', why: 'full' },
    ] as unknown as ReadonlyArray<Notice>;
    const [delivery, waiting] = journalDispatches([], null, notices, null);
    expect(delivery!.delivered).toEqual(delivered);
    expect(waiting!.delivered).toBeUndefined();
  });
});

/** **Le cap changé au large** (#449) : sans pays, la mer se dit en degrés. */
describe('a course changed towards the open sea', () => {
  it('names the point, not an empty country', () => {
    const notice: Notice = {
      kind: 'courseChanged',
      at: NOON,
      hostCountry: '',
      point: { lon: 130, lat: 20 },
      arrivesAt: NOON + HOUR,
    };
    const [dispatch] = journalDispatches([], null, [notice]);
    expect(dispatch!.text).toContain(fr.aim.pointAt(130, 20));
  });
});

describe('the second leg of a blitzkrieg (ADR 0039 §6)', () => {
  const base = {
    kind: 'blitzkrieg' as const,
    at: NOON,
    hostCountry: 'BEL',
    point: { lon: 5.57, lat: 50.63 },
    name: 'Liège',
    then: { hostCountry: 'BEL', point: { lon: 4.87, lat: 50.47 }, name: 'Namur' },
  };
  const said = (notice: Notice) => journalDispatches([], null, [notice])[0]!;

  it('says the column runs on, held, and when it reaches the second target', () => {
    const dispatch = said({ ...base, outcome: 'onward', arrivesAt: NOON + HOUR });
    expect(dispatch.text).toMatch(/^Liège : terrain tenu\. La colonne file sur Namur — arrivée à/);
    expect(dispatch.severity).toBe('notable');
  });

  it('says the second leg fell with the first', () => {
    expect(said({ ...base, outcome: 'lost' }).text).toContain(
      'Namur tombe : les survivants rentrent',
    );
  });

  it('says why the column stayed, by the refusal’s own words', () => {
    const dispatch = said({
      ...base,
      outcome: 'halted',
      refusal: 'NO_ROUNDS',
      details: {},
      troopIds: ['t1'],
    });
    expect(dispatch.text).toContain(fr.errors.NO_ROUNDS());
    expect(dispatch.text).toContain('Elle reste sur place');
    expect(dispatch.stood).toEqual({
      text: `reste à Liège — ${fr.errors.NO_ROUNDS()}`,
      reread: fr.blitzkrieg.reread(asClockTime(NOON)),
      troopIds: ['t1'],
    });
    expect(dispatch.severity).toBe('critical');
  });
});

/** **La cargaison coulée attend la scène** (#513) : sa dépêche disait la perte avant le naufrage. */
describe('the dispatch of a drowned cargo', () => {
  const drowned = (combatId?: string): Notice => ({
    kind: 'drownedAtSea',
    at: NOON,
    point: { lon: 2.5, lat: 54.5 },
    men: 40,
    machines: 0,
    ...(combatId === undefined ? {} : { combatId }),
  });
  const filed = (combatId?: string) => journalDispatches([], null, [drowned(combatId)]);

  it('waits for the scene of its own engagement, and only while the map holds it', () => {
    expect(withoutHeld(filed('c1'), new Set(['c1']))).toEqual([]);
    expect(withoutHeld(filed('c1'), new Set(['c2']))).toHaveLength(1);
    expect(withoutHeld(filed('c1'), new Set())).toHaveLength(1);
  });

  it('is not held when it names no combat, or a combat the map does not hold', () => {
    expect(withoutHeld(filed(), new Set(['c1']))).toHaveLength(1);
    expect(withoutHeld(filed('c1'), new Set(['c2']))).toHaveLength(1);
  });

  it('holds no other dispatch', () => {
    const journal = journalDispatches([battle(NOON)], null, [finished(NOON), drowned('c1')]);
    expect(withoutHeld(journal, new Set(['c1']))).toHaveLength(2);
  });
});

describe('a harvest dispatch', () => {
  it('writes quantities like a loot line, never a raw float', () => {
    const [done] = journalDispatches(
      [],
      null,
      [
        {
          kind: 'harvestReturned',
          at: NOON,
          delivered: { food: 0, steel: 0, coal: 187.39999999999998, oil: 0, ammunition: 0 },
          kept: { food: 0, steel: 0, coal: 0, oil: 0, ammunition: 0 },
          skipped: 0,
        },
      ],
      null,
    );
    expect(done?.text).toContain('187,4 charbon');
    expect(done?.text).not.toContain('187.39');
  });
});

describe('the dispatches of the harvest brought back (#548)', () => {
  const none = { food: 0, steel: 0, coal: 0, oil: 0, ammunition: 0 };

  it('says the new rule once, as a notable supply dispatch', () => {
    const [rule] = journalDispatches([], null, [{ kind: 'harvestCommissioned', at: NOON }], null);
    expect(rule).toMatchObject({ kind: 'supply', severity: 'notable' });
    expect(rule?.text).toContain('la récolte se rapporte');
    expect(rule?.text).toContain('fondation');
  });

  it('tells a returned tour: what went to the stock, what stayed aboard, the sites it skipped', () => {
    const [back] = journalDispatches(
      [],
      null,
      [
        {
          kind: 'harvestReturned',
          at: NOON,
          delivered: { ...none, coal: 200 },
          kept: { ...none, steel: 40 },
          skipped: 2,
        },
      ],
      null,
    );
    expect(back?.text).toContain('200 charbon au stock');
    expect(back?.text).toContain('40 acier encore à bord faute de place');
    expect(back?.text).toContain('2 exploitations sautées');
  });

  it('tells a plundered heap to its owner and to the raider, not a plundered warehouse', () => {
    const [owner, raider, warehouse] = journalDispatches(
      [],
      null,
      [
        {
          kind: 'sitePlundered',
          at: NOON,
          building: 'mine',
          regionName: 'Nord',
          taken: { ...none, coal: 170 },
          storageLost: none,
        },
        {
          kind: 'lootTaken',
          at: NOON,
          building: 'mine',
          regionName: 'Nord',
          loot: { ...none, coal: 170 },
        },
        {
          kind: 'sitePlundered',
          at: NOON,
          building: 'warehouse',
          regionName: 'Marne',
          taken: { ...none, coal: 170 },
          storageLost: none,
        },
      ] as unknown as ReadonlyArray<Notice>,
      null,
    );
    expect(owner).toMatchObject({ kind: 'sitePlundered', severity: 'critical' });
    expect(owner?.text).toContain('Tas pillé');
    expect(owner?.text).toContain('170 charbon');
    expect(owner?.text).not.toContain('faute de place');
    expect(raider?.text).toContain('Tas pillé');
    expect(raider?.text).toContain('170 charbon');
    expect(warehouse?.text).not.toContain('Tas pillé');
  });

  it('tells a full heap in the gender of its building, with the place of its exploitation', () => {
    const [farm, well] = journalDispatches(
      [],
      null,
      [
        {
          kind: 'heapFull',
          at: NOON,
          building: 'farm',
          regionName: 'Bretagne',
          resource: 'food',
          amount: 576,
          place: { lon: -1.7, lat: 48.1 },
        },
        {
          kind: 'heapFull',
          at: NOON,
          building: 'oilWell',
          regionName: 'Prahova',
          resource: 'oil',
          amount: 144,
        },
      ] as unknown as ReadonlyArray<Notice>,
      null,
    );
    expect(farm).toMatchObject({
      severity: 'notable',
      place: { lon: -1.7, lat: 48.1 },
      text: 'Ferme de Bretagne arrêtée : son tas est plein, 576 vivres. Rien ne se perd. Une tournée qui ramasse le tas remet l’exploitation en marche.',
    });
    expect(well?.text).toContain(
      'Puits de pétrole de Prahova arrêté : son tas est plein, 144 pétrole.',
    );
  });
});

/** **Une dépêche par motif, et la famine reste au capteur** (ADR 0044 §5, #622). */
describe('a lifted capture', () => {
  const lifted = (side: 'capturer' | 'defender', reason?: 'left' | 'gone' | 'starving') =>
    journalDispatches([], null, [
      {
        kind: 'captureCancelled',
        at: NOON,
        side,
        site: { kind: 'building', building: 'mine', regionId: 'RUS-2335' },
        regionName: 'Pskov',
        ...(reason === undefined ? {} : { reason }),
      } as unknown as Notice,
    ])[0]!.text;

  it('tells the capturer his army came home hungry, and the defender only that it is lifted', () => {
    expect(lifted('capturer', 'starving')).toContain('l’armée a faim');
    expect(lifted('defender', 'starving')).not.toContain('faim');
    expect(lifted('defender', 'starving')).toContain('est levée');
  });
});

describe('the dispatches of a strike on a building (ADR 0046)', () => {
  const read = (notice: Notice) => journalDispatches([], null, [notice])[0]!;

  it('tells the owner what was struck, the notch it took and when it is back, and alarms', () => {
    const damaged = read({
      kind: 'buildingStruck',
      at: NOON,
      building: 'airfield',
      regionName: 'Marne',
      integrity: 'damaged',
      restoresAt: NOON + 3_600_000,
    });
    expect(damaged.text).toBe(
      'Aérodrome de Marne frappé — endommagé : un second coup le désactiverait.',
    );
    expect(isAlarm(damaged.kind)).toBe(true);
    expect(damaged.severity).toBe('notable');
    const disabled = read({
      kind: 'buildingStruck',
      at: NOON,
      building: 'barracks',
      regionName: 'Marne',
      integrity: 'disabled',
      restoresAt: NOON + 3_600_000,
    });
    expect(disabled.text).toContain('frappée — désactivée');
    expect(disabled.severity).toBe('critical');
    expect(disabled.resolutionAt).toBeDefined();
    /** ADR 0046 §8 (#648) : un QG désactivé ne lance plus de chantier, ses mouvements partent. */
    const hq = read({
      kind: 'buildingStruck',
      at: NOON,
      building: 'hq',
      regionName: 'Paris',
      integrity: 'disabled',
      restoresAt: NOON + 3_600_000,
    });
    expect(hq.text).toContain('ni chantier ni recherche');
    expect(hq.text).not.toContain('ni départ');
  });

  it('tells the striker the notch he landed, or that the garrison held him off, with his losses', () => {
    const landed = read({
      kind: 'strikeDelivered',
      at: NOON,
      building: 'warehouse',
      regionName: 'Ruhr',
      notch: 'disabled',
      destroyed: 2,
      combatId: null,
    });
    expect(landed.text).toBe('Frappe portée — Entrepôt de Ruhr désactivé. Pertes : 2 troupes.');
    const repelled = read({
      kind: 'strikeDelivered',
      at: NOON,
      building: 'warehouse',
      regionName: 'Ruhr',
      notch: null,
      destroyed: 1,
      combatId: null,
    });
    expect(repelled.text).toContain('aucun bombardier n’a passé la garnison');
    expect(repelled.text).toContain('Pertes : 1 troupe.');
  });

  it('tells the striker why he found nothing', () => {
    const said = (reason: 'gone' | 'disabled' | 'immune') =>
      read({
        kind: 'strikeFoundNothing',
        at: NOON,
        building: 'port',
        regionName: 'Ruhr',
        reason,
      }).text;
    expect(said('immune')).toContain('venait de se rétablir et reste à l’abri');
    expect(said('disabled')).toContain('Port était déjà désactivé');
    expect(said('gone')).toContain('Port n’est plus là');
    const barracks = read({
      kind: 'strikeFoundNothing',
      at: NOON,
      building: 'barracks',
      regionName: 'Ruhr',
      reason: 'disabled',
    });
    expect(barracks.text).toContain('Caserne était déjà désactivée');
  });
});

describe('the account of a pass of defence (ADR 0046)', () => {
  it('says the garrison fired first, from either camp', () => {
    expect(fr.combat.beats(true, 40, 100, false, true)).toBe(
      'leur garnison tire la première et en abat 40, notre riposte en abat 100',
    );
    expect(fr.combat.beats(false, 100, 40, false, true)).toBe(
      'notre garnison tire la première et en abat 40, leur riposte en abat 100',
    );
  });
});
