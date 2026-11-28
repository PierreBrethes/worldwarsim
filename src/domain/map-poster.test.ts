import { describe, expect, it } from 'vitest';
import { buildLabels, type MapMarker } from './labels';
import { posterOf, type Poster } from './map-poster';
import type { LonLat } from './geo';
import type { ArcView, PlayerView } from './player-view';
import { directRoute } from './routing';
import { fr, stackLabel } from '@/i18n/fr';
import { asClockTime } from './duration';
import type { WorkSite } from './construction';

const LOADED_AT = 1_700_000_000_000;
const route = directRoute([0, 0], [1, 1], 'land', 10);

const me = {
  ink: '#2f4f78',
  research: { researched: [], running: null, queue: [] },
  troops: [
    {
      id: 't1',
      role: 'infantry',
      tier: 1,
      strength: 50,
      nominalStrength: 100,
      stationedAt: { kind: 'building', buildingId: 'b-mine' },
      supplied: true,
    },
  ],
  stationedCargo: [],
  upkeep: { troops: 1 },
  buildings: [
    { id: 'b-mine', key: 'mine', regionId: 'r-coal', level: 2, nextLevelMinutes: 60 },
    { id: 'b-arsenal', key: 'arsenal', regionId: 'r-plain', level: 1, nextLevelMinutes: 60 },
    { id: 'b-barracks', key: 'barracks', regionId: 'r-plain', level: 1, nextLevelMinutes: 60 },
  ],
  extraction: [
    {
      buildingId: 'b-mine',
      key: 'mine',
      regionId: 'r-coal',
      level: 2,
      deposit: 'coal',
      perHour: 12,
      nationalPerHour: 12,
      heapPerHour: 0,
      linked: true,
    },
  ],
  chains: [
    {
      by: 'arsenal',
      output: 'ammunition',
      perHour: 3,
      level: 1,
      order: { ordered: 40, produced: 10 },
    },
  ],
  regions: [
    { id: 'r-coal', linked: true },
    { id: 'r-plain', linked: false },
  ],
} as unknown as PlayerView['me'];

const view = (override: Partial<PlayerView> = {}): PlayerView =>
  ({
    mode: 'mondiale',
    arcs: [],
    camps: [],
    captures: [],
    loadedAt: LOADED_AT,
    me,
    ...override,
  }) as PlayerView;

const building = (
  id: string,
  key: string,
  regionId: string,
  works: WorkSite | null = null,
  level = 2,
) =>
  ({
    kind: 'building',
    id: `m-${id}`,
    lonLat: null,
    buildingId: id,
    key,
    regionId,
    regionName: 'Marne',
    hostCountry: 'France',
    name: key,
    level,
    plate: null,
    works,
    reach: null,
    ink: '#2f4f78',
  }) as MapMarker;

const posterFor = (v: PlayerView, markers: ReadonlyArray<MapMarker>, id: string): Poster | null => {
  const label = buildLabels(v, markers).find((candidate) => candidate.id === id);
  if (label === undefined) throw new Error(`no label ${id}`);
  return posterOf(label, v, LOADED_AT);
};

const texts = (poster: Poster | null) => JSON.stringify(poster);

const capture = (side: 'capturer' | 'defender', id: string): PlayerView['captures'][number] => ({
  id: `c-${side}`,
  side,
  target: { kind: 'building', id },
  site: { kind: 'building', building: 'arsenal', regionId: 'r-plain' },
  regionName: 'Marne',
  point: [0, 0],
  clock: { progress: 0.5, at: LOADED_AT, rate: 1, durationMs: 3_600_000, rest: null },
  completesAt: LOADED_AT + 1_800_000,
  stoppedAt: null,
});

describe('a struck building on the poster of its owner (ADR 0046)', () => {
  const struck = (integrity: 'damaged' | 'disabled', id = 'b-arsenal') =>
    view({
      me: {
        ...me,
        buildings: me.buildings.map((one) =>
          one.id === id ? { ...one, integrity, restoresAt: LOADED_AT + 3_600_000 } : one,
        ),
      } as PlayerView['me'],
    });
  const chipOf = (v: PlayerView) =>
    posterFor(v, [building('b-arsenal', 'arsenal', 'r-plain')], 'm-b-arsenal')?.lines.find(
      (line) => line.kind === 'chip' && line.label === 'état',
    );

  it('says damaged or disabled, and the hour it is back', () => {
    const back = asClockTime(LOADED_AT + 3_600_000);
    expect(chipOf(struck('damaged'))).toEqual({
      kind: 'chip',
      label: 'état',
      chip: `endommagé · intact vers ${back}`,
      tone: 'cut',
    });
    expect(chipOf(struck('disabled'))).toMatchObject({
      chip: `désactivé · rétabli vers ${back}`,
    });
  });

  it('says nothing of an intact building', () => {
    expect(chipOf(view())).toBeUndefined();
  });
});

describe('a capture on the poster', () => {
  it('tells the defender how far it went and when the site is lost', () => {
    const poster = posterFor(
      view({ captures: [capture('defender', 'b-arsenal')] }),
      [building('b-arsenal', 'arsenal', 'r-plain')],
      'm-b-arsenal',
    );
    expect(poster?.lines).toContainEqual({
      kind: 'chip',
      label: 'capture',
      chip: `50 % · perdu vers ${asClockTime(LOADED_AT + 1_800_000)}`,
      tone: 'cut',
    });
  });

  /** **Gelée faute de vivres, ou due** (ADR 0044, #622) : l'affiche dit comme l'anneau. */
  it('says a suspended capture waits for food, and a due one concludes, with no late hour', () => {
    const chipOf = (over: Partial<PlayerView['captures'][number]>) =>
      posterFor(
        view({ captures: [{ ...capture('capturer', 'b-arsenal'), ...over }] }),
        [building('b-arsenal', 'arsenal', 'r-plain')],
        'm-b-arsenal',
      )?.lines.find((line) => line.kind === 'chip' && line.label === 'capture');
    expect(chipOf({ completesAt: LOADED_AT - 1, suspended: true })).toMatchObject({
      chip: 'suspendue : l’armée a faim',
    });
    expect(chipOf({ side: 'defender', completesAt: LOADED_AT - 1 })).toMatchObject({
      chip: expect.stringContaining('en cours de conclusion'),
    });
  });

  it('tells the capturer on the pile that holds the site', () => {
    const pile: MapMarker = {
      kind: 'stack',
      id: 'pile',
      lonLat: [0, 0],
      station: { kind: 'building', buildingId: 'b-mine' },
      stack: { infantry: 1 },
      place: 'Marne',
      pieces: { groups: [], troopIds: [], squad: false },
      ink: '#2f4f78',
    };
    const held = {
      ...pile,
      station: {
        kind: 'point',
        lonLat: [0, 0],
        country: 'FRA',
        afloat: false,
        ground: 'land',
        coastal: false,
      },
    } as MapMarker;
    const troops = [{ ...me.troops[0]!, stationedAt: (held as { station: unknown }).station }];
    const poster = posterFor(
      view({ captures: [capture('capturer', 'b-x')], me: { ...me, troops } as PlayerView['me'] }),
      [held],
      'pile',
    );
    expect(poster?.lines).toContainEqual(expect.objectContaining({ label: 'capture', tone: 'ok' }));
  });
});

describe('posterOf', () => {
  it('reads my posted pile off the troops at its address, titled by its place', () => {
    const pile: MapMarker = {
      kind: 'stack',
      id: 'pile',
      lonLat: [0, 0],
      station: { kind: 'building', buildingId: 'b-mine' },
      stack: { infantry: 1 },
      place: 'Marne',
      pieces: { groups: [], troopIds: [], squad: false },
      ink: '#2f4f78',
    };
    const poster = posterFor(view(), [pile], 'pile');
    expect(poster?.title).toBe('Marne · 1');
    expect(poster?.eyebrow).toBe('troupe seule · entamée');
    expect(poster?.stats?.map((row) => row.key)).toEqual(
      expect.arrayContaining(['pace', 'fuel', 'detection', 'rounds', 'reach', 'loot', 'upkeep']),
    );
    expect(
      posterFor(view({ mode: 'blitz' }), [pile], 'pile')?.stats?.map((row) => row.key),
    ).toEqual(['pace', 'detection', 'reach']);
    expect(poster?.pile?.lines).toEqual([
      expect.objectContaining({ role: 'infantry', troops: 1, health: 50, notches: 5 }),
    ]);

    const empty = { ...pile, station: { kind: 'building', buildingId: 'b-arsenal' } } as MapMarker;
    expect(posterFor(view(), [empty], 'pile')).toBeNull();
  });

  it('says on the pile a blitzkrieg left standing why it stayed (#451)', () => {
    const at = { kind: 'point', lonLat: [3, 3] } as const;
    const troop = {
      id: 't1',
      role: 'armor',
      tier: 1,
      strength: 100,
      nominalStrength: 100,
      stationedAt: at,
      supplied: true,
    };
    const pile = {
      kind: 'stack',
      id: 'pile',
      lonLat: [3, 3],
      station: at,
      stack: { armor: 1 },
      place: 'Aisne',
      plate: null,
      pieces: { groups: [], troopIds: ['t1'], squad: false },
      ink: '#2f4f78',
    } as unknown as MapMarker;
    const stood = {
      text: 'reste à Liège — plus de coups',
      reread: 'relu à 13:10',
      troopIds: ['t1'],
    };
    const v = {
      ...view({ me: { ...me, troops: [troop] } as unknown as PlayerView['me'] }),
      journal: [{ place: null, stood }],
    } as unknown as PlayerView;
    expect(posterFor(v, [pile], 'pile')?.lines.slice(0, 2)).toEqual([
      { kind: 'text', text: stood.text, tone: 'alarm' },
      { kind: 'text', text: stood.reread },
    ]);
  });

  it('says on its kicker what the pile is: how many troops, or one, whole or worn', () => {
    const at = { kind: 'point', lonLat: [3, 3] } as const;
    const troop = (id: string, strength: number) => ({
      id,
      role: 'infantry',
      tier: 1,
      strength,
      nominalStrength: 100,
      stationedAt: at,
      supplied: true,
    });
    const pile = {
      kind: 'stack',
      id: 'pile',
      lonLat: [3, 3],
      station: at,
      stack: { infantry: 1 },
      place: 'Aisne',
      plate: null,
      pieces: { groups: [], troopIds: [], squad: false },
      ink: '#2f4f78',
    } as unknown as MapMarker;
    const holding = (...troops: ReturnType<typeof troop>[]) =>
      view({ me: { ...me, troops } as unknown as PlayerView['me'] });

    expect(posterFor(holding(troop('a', 100)), [pile], 'pile')?.eyebrow).toBe('troupe seule');
    expect(
      posterFor(
        holding(troop('a', 100), troop('b', 40), troop('c', 100), troop('d', 100)),
        [pile],
        'pile',
      )?.eyebrow,
    ).toBe('pile · 4 troupes');
  });

  it('counts down the reload of a Blitz troop that struck', () => {
    const pile: MapMarker = {
      kind: 'stack',
      id: 'pile',
      lonLat: [0, 0],
      station: { kind: 'building', buildingId: 'b-mine' },
      stack: { infantry: 1 },
      place: 'Marne',
      pieces: { groups: [], troopIds: [], squad: false },
      ink: '#2f4f78',
    };
    const reloading = {
      ...me,
      troops: [{ ...me.troops[0]!, reloadUntil: LOADED_AT + 42_000 }],
    } as PlayerView['me'];
    expect(posterFor(view({ me: reloading }), [pile], 'pile')?.lines).toContainEqual({
      kind: 'chip',
      label: 'rechargement',
      chip: '0:42',
      tone: 'cut',
    });
    expect(posterFor(view(), [pile], 'pile')?.lines).toEqual([]);

    const emplacing = {
      ...me,
      troops: [{ ...me.troops[0]!, role: 'artillery', emplacedAt: LOADED_AT + 12_000 }],
    } as PlayerView['me'];
    expect(posterFor(view({ me: emplacing }), [pile], 'pile')?.lines).toContainEqual({
      kind: 'chip',
      label: 'en batterie dans',
      chip: '0:12',
      tone: 'ok',
    });
  });

  it('dates my movement by its arrival and fills the bar to its progress', () => {
    const arc: ArcView = {
      state: 'mine',
      id: 'mv',
      from: [0, 0],
      to: [1, 1],
      route,
      originLabel: 'Marne',
      destinationLabel: 'Meuse',
      type: 'march',
      stack: { armor: 1 },
      troopIds: [],
      schedule: {
        departedAt: LOADED_AT - 60 * 60_000,
        arrivesAt: LOADED_AT + 90 * 60_000,
        heldAt: null,
        holdUntil: null,
      },
    };
    const poster = posterFor(view({ arcs: [arc] }), [], 'mv');
    expect(poster).toMatchObject({
      eyebrow: 'mouvement · le mien',
      title: '1 blindé',
      bar: 0.4,
      loading: null,
    });
    const until = LOADED_AT + 3_600_000;
    const loading = {
      ...arc,
      mission: { kind: 'plunder', phase: 'presence', buildingId: 'b', presenceEndsAt: until },
    } as ArcView;
    expect(posterFor(view({ arcs: [loading] }), [], 'mv')?.loading).toBe(until);
    expect(poster?.lines).toContainEqual({
      kind: 'row',
      label: 'Marne → Meuse',
      value: asClockTime(LOADED_AT + 90 * 60_000),
    });
  });

  it('says on its poster how long a Japanese fleet at sea keeps its course free (#449)', () => {
    const fleet: ArcView = {
      state: 'mine',
      id: 'fleet',
      from: [140, 30],
      to: [150, 30],
      route: directRoute([140, 30], [150, 30], 'sea', 10),
      originLabel: '',
      destinationLabel: '',
      type: 'march',
      stack: { carrier: 1 },
      troopIds: [],
      schedule: {
        departedAt: LOADED_AT - 30 * 60_000,
        arrivesAt: LOADED_AT + 90 * 60_000,
        heldAt: null,
        holdUntil: null,
      },
    };
    const japanese = view({ arcs: [fleet], me: { ...me, asset: 'carrierDoctrine' } });
    expect(posterFor(japanese, [], 'fleet')?.lines).toContainEqual({
      kind: 'text',
      text: fr.course.free(asClockTime(LOADED_AT + 30 * 60_000)),
      tone: 'free',
    });
  });

  it('gives a producer its rate and says whether its region still carries its colour', () => {
    const mine = posterFor(view(), [building('b-mine', 'mine', 'r-coal')], 'm-b-mine');
    expect(mine).toMatchObject({ eyebrow: 'site · Marne', title: 'Mine, niv. 2', bar: null });
    expect(mine?.lines).toEqual([{ kind: 'chip', label: 'réseau', chip: 'relié', tone: 'ok' }]);
    expect(mine?.stats).toContainEqual({
      key: 'production',
      reading: expect.objectContaining({ value: 12, resource: 'coal' }),
    });

    // Le seul arsenal de la chaîne tient son débit et son lot, et sa région est coupée.
    const arsenal = posterFor(
      view(),
      [building('b-arsenal', 'arsenal', 'r-plain', null, 1)],
      'm-b-arsenal',
    );
    expect(arsenal?.stats).toContainEqual({
      key: 'production',
      reading: expect.objectContaining({ value: 3, resource: 'ammunition' }),
    });
    expect(arsenal?.lines).toContainEqual({
      kind: 'chip',
      label: 'réseau',
      chip: 'hors réseau',
      tone: 'cut',
    });
    expect(arsenal?.bar).toBe(0.25);
  });

  it('says nothing of a network a barracks does not belong to, and counts its raise down', () => {
    const raise: WorkSite = {
      workId: 'w',
      phase: 'raising',
      key: 'barracks',
      regionId: 'r-plain',
      point: null,
      regionName: 'Marne',
      level: 2,
      rank: 0,
      finishesAt: LOADED_AT + 15 * 60_000,
      minutes: 60,
    };
    const barracks = posterFor(
      view(),
      [building('b-barracks', 'barracks', 'r-plain', raise, 1)],
      'm-b-barracks',
    );
    expect(barracks).toMatchObject({
      eyebrow: 'élévation · Marne',
      title: 'Caserne, niv. 1 → 2',
      lines: [{ kind: 'row', label: 'reste', value: '00:15:00' }],
      bar: 0.75,
    });
  });

  it('counts down the battery of a gun in garrison, on its building (B20)', () => {
    const garrisoned = {
      ...me,
      troops: [
        {
          ...me.troops[0]!,
          role: 'artillery',
          stationedAt: { kind: 'building', buildingId: 'b-barracks' },
          emplacedAt: LOADED_AT + 18_000,
        },
      ],
    } as PlayerView['me'];
    const barracks = posterFor(
      view({ me: garrisoned }),
      [building('b-barracks', 'barracks', 'r-plain', null, 1)],
      'm-b-barracks',
    );
    expect(barracks?.lines).toContainEqual({
      kind: 'chip',
      label: 'en batterie dans',
      chip: '0:18',
      tone: 'ok',
    });
  });

  it('names a site where nothing stands yet: rising by what is left, queued by its rank', () => {
    const rising: WorkSite = {
      workId: 'w',
      phase: 'rising',
      key: 'farm',
      regionId: 'r-a',
      point: null,
      regionName: 'Meuse',
      level: 1,
      rank: 0,
      finishesAt: LOADED_AT + 24 * 60_000,
      minutes: 60,
    };
    const site = (works: WorkSite) =>
      ({ ...building('x', 'farm', 'r-a', works), buildingId: null, level: null }) as MapMarker;
    expect(posterFor(view(), [site(rising)], 'm-x')).toMatchObject({
      eyebrow: 'chantier · Meuse',
      title: 'Ferme, niv. 1',
      lines: [{ kind: 'row', label: 'reste', value: '00:24:00' }],
      bar: 0.6,
    });
    /** Revue de #648 : figé, il dit son reste fixe et sa barre ne bouge pas. */
    const frozen = { ...rising, frozenMinutesLeft: 24 };
    expect(posterFor(view(), [site(frozen)], 'm-x')).toMatchObject({
      lines: [{ kind: 'text', text: fr.works.frozen('00:24:00') }],
      bar: 0.6,
    });
    /** Son QG tombé (ADR 0048 §2, #739) : le reste figé le dit, plutôt qu'un QG désactivé. */
    const fallen = view({ me: { ...me, hqFellAt: 0, buildings: [] } as PlayerView['me'] });
    expect(posterFor(fallen, [site(frozen)], 'm-x')).toMatchObject({
      lines: [{ kind: 'text', text: fr.works.frozen('00:24:00', true) }],
    });
    const queued = { ...rising, phase: 'queued', rank: 2, finishesAt: null } as const;
    expect(posterFor(view(), [site(queued)], 'm-x')).toMatchObject({
      eyebrow: 'en file · Meuse',
      title: 'Ferme, niv. 1',
      lines: [{ kind: 'text', text: 'après 2 chantiers' }],
      bar: null,
    });
  });

  it('never prints the type nor the composition of an enemy movement it has not pierced', () => {
    const arc: ArcView = {
      state: 'enemyDetected',
      id: 'foe',
      from: [0, 0],
      to: [1, 1],
      route,
      detector: 'troop',
      detectorRegion: null,
      headingDegrees: 90,
      headingAtMe: true,
      identification: { pierced: false },
      arrivesAt: LOADED_AT + 30 * 60_000,
      seenTo: LOADED_AT + 10 * 60_000,
      since: LOADED_AT - 40 * 60_000,
    };
    const poster = posterFor(view({ arcs: [arc] }), [], 'foe');
    // In sight, the hour of its first observation — the camp's rule, and the annotation's (H3).
    expect(poster).toMatchObject({
      eyebrow: `relevé · ${asClockTime(LOADED_AT - 40 * 60_000)}`,
      washed: true,
      pile: null,
      bar: null,
    });
    expect(poster?.stats ?? null).toBeNull();
    expect(poster?.lines).toEqual([
      { kind: 'text', text: 'composition inconnue, nation inconnue' },
      { kind: 'row', label: 'arrivée estimée', value: `~${asClockTime(LOADED_AT + 30 * 60_000)}` },
      { kind: 'chip', label: 'cap', chip: 'sur nous · estimé', tone: 'cut' },
      { kind: 'text', text: 'Ce que valent les types du jeu se lit à l’abaque.' },
    ]);
    expect(texts(poster)).not.toMatch(/marche|attaque|raid/);
  });

  /** **Ultra** (ADR 0047 §3) : la destination entendue, sur la fiche du relevé, en vue ou figé. */
  it('names the destination a British station heard, with the Ultra mention', () => {
    const destination = { lonLat: [3, 2] as LonLat, label: 'Malte' };
    const heard: ArcView = {
      state: 'enemyDetected',
      id: 'foe',
      from: [0, 0],
      to: [1, 1],
      route,
      detector: 'station',
      detectorRegion: 'Kent',
      headingDegrees: 90,
      headingAtMe: false,
      identification: { pierced: false },
      arrivesAt: LOADED_AT + 30 * 60_000,
      seenTo: LOADED_AT + 10 * 60_000,
      since: LOADED_AT - 40 * 60_000,
      destination,
    };
    const row = { kind: 'row', label: fr.posters.ultraDestination, value: 'Malte' };
    expect(posterFor(view({ arcs: [heard] }), [], 'foe')?.lines).toContainEqual(row);
    const remembered: ArcView = {
      state: 'lastKnown',
      id: 'foe',
      from: [0, 0],
      to: [1, 1],
      route,
      detector: 'station',
      detectorRegion: 'Kent',
      headingDegrees: 90,
      identification: { pierced: false },
      lastSeenAt: LOADED_AT - 5 * 60_000,
      destination,
    };
    expect(posterFor(view({ arcs: [remembered] }), [], 'foe')?.lines).toContainEqual(row);
  });

  it('names the pile a Guet has read, never its order, and sends to the gunnery', () => {
    const arc: ArcView = {
      state: 'enemyDetected',
      id: 'foe',
      from: [0, 0],
      to: [1, 1],
      route,
      detector: 'troop',
      detectorRegion: null,
      headingDegrees: 90,
      headingAtMe: false,
      identification: { pierced: true, stack: { infantry: 2 }, readAt: null },
      arrivesAt: LOADED_AT + 30 * 60_000,
      seenTo: LOADED_AT + 10 * 60_000,
      since: LOADED_AT - 40 * 60_000,
    };
    const poster = posterFor(view({ arcs: [arc] }), [], 'foe');
    expect(poster?.lines[0]).toEqual({
      kind: 'text',
      text: `${stackLabel({ infantry: 2 })}, nation inconnue`,
    });
    expect(texts(poster)).not.toMatch(/marche|attaque|raid/);
    expect(poster?.lines).toContainEqual({
      kind: 'text',
      text: 'Les types sont classés à l’abaque.',
    });
    expect(poster?.stats ?? null).toBeNull();
    expect(poster?.pile).toBeNull();
  });

  it('dates a last known position and a camp by the hour they were seen', () => {
    const lastKnown: ArcView = {
      state: 'lastKnown',
      id: 'old',
      from: [0, 0],
      to: [1, 1],
      route,
      detector: 'troop',
      detectorRegion: null,
      headingDegrees: 0,
      identification: { pierced: false },
      lastSeenAt: LOADED_AT - 125 * 60_000,
    };
    const camp: MapMarker = {
      kind: 'camp',
      id: 'camp',
      campId: 'c1',
      lonLat: [0, 0],
      medium: 'land',
      lastKnown: false,
      since: LOADED_AT - 60_000,
      seenMinutesAgo: null,
      lastSeenAt: null,
      identification: { pierced: false },
    };
    const v = view({
      arcs: [lastKnown],
      camps: [
        {
          id: 'c1',
          since: LOADED_AT - 60_000,
          seenMinutesAgo: null,
          identification: { pierced: false },
        },
      ] as unknown as PlayerView['camps'],
    });
    // The served instant, never re-derived from an age against the load: the two drift apart.
    expect(posterFor(v, [], 'old')?.eyebrow).toBe(
      `relevé · ${asClockTime(LOADED_AT - 125 * 60_000)}`,
    );
    expect(posterFor(v, [camp], 'camp')).toMatchObject({
      eyebrow: `relevé · ${asClockTime(LOADED_AT - 60_000)}`,
      title: 'force posée',
      washed: true,
    });
  });

  /** **Une force posée relevée par un Guet** dit sa pile sur sa fiche (ADR 0037 §5). */
  it('names the pile of a camp a Guet has read', () => {
    const identification = {
      pierced: true,
      stack: { infantry: 3, armor: 1 },
      readAt: null,
    } as const;
    const camp: MapMarker = {
      kind: 'camp',
      id: 'camp',
      campId: 'c1',
      lonLat: [0, 0],
      medium: 'land',
      lastKnown: false,
      since: LOADED_AT - 60_000,
      seenMinutesAgo: null,
      lastSeenAt: null,
      identification,
    };
    const v = view({
      camps: [
        { id: 'c1', since: LOADED_AT - 60_000, seenMinutesAgo: null, identification },
      ] as unknown as PlayerView['camps'],
    });
    expect(posterFor(v, [camp], 'camp')?.lines).toEqual([
      { kind: 'text', text: `${stackLabel(identification.stack)}, nation inconnue` },
      { kind: 'text', text: 'Les types sont classés à l’abaque.' },
    ]);
  });

  it('dates on the sheet a pile no Guet reads any more', () => {
    const readAt = LOADED_AT - 30 * 60_000;
    const identification = { pierced: true, stack: { infantry: 1 }, readAt } as const;
    const camp: MapMarker = {
      kind: 'camp',
      id: 'camp',
      campId: 'c1',
      lonLat: [0, 0],
      medium: 'land',
      lastKnown: true,
      since: LOADED_AT - 60 * 60_000,
      seenMinutesAgo: 30,
      lastSeenAt: readAt,
      identification,
    };
    const v = view({
      camps: [
        { id: 'c1', since: LOADED_AT - 60 * 60_000, lastSeenAt: readAt, identification },
      ] as unknown as PlayerView['camps'],
    });
    expect(posterFor(v, [camp], 'camp')?.lines[0]).toEqual({
      kind: 'text',
      text: `${stackLabel({ infantry: 1 })}, nation inconnue, lue à ${asClockTime(readAt)}`,
    });
  });

  it('reads a neutral objective off what is public, and nothing of its garrison', () => {
    const objective: MapMarker = {
      kind: 'objective',
      id: 'obj',
      objectiveId: 'o1',
      lonLat: [0, 0],
      name: 'convoi immobilisé',
      tier: 'forces irrégulières légères',
      depot: '120 acier',
      emptied: false,
    };
    expect(posterFor(view(), [objective], 'obj')).toEqual({
      eyebrow: 'objectif neutre',
      title: 'convoi immobilisé',
      washed: false,
      lines: [
        { kind: 'text', text: 'forces irrégulières légères' },
        { kind: 'row', label: 'dépôt restant', value: '120 acier' },
      ],
      bar: null,
      loading: null,
      pile: null,
    });
  });
});

describe('the Blitz poster', () => {
  it('says what a neutral city pays and that nobody holds it', () => {
    const city = {
      kind: 'installation',
      id: 'n-city',
      buildingId: 'city-1',
      key: 'city',
      regionId: 'r-plain',
      lonLat: [2, 48],
      name: 'Ville',
      plate: null,
      washed: false,
      neutral: { lonLat: [2, 48] },
    } as MapMarker;
    expect(posterFor(view({ mode: 'blitz' }), [city], 'n-city')).toMatchObject({
      eyebrow: 'neutre',
      title: 'Ville',
      lines: [
        { kind: 'row', label: 'fonds', value: '+15/min' },
        { kind: 'text', text: 'personne ne la tient — l’infanterie la capture' },
      ],
    });
  });

  it('adds the funds my HQ pays, in a Blitz only', () => {
    const hq = building('b-hq', 'hq', 'r-plain', null, 1);
    expect(posterFor(view({ mode: 'blitz' }), [hq], 'm-b-hq')!.lines).toEqual([
      { kind: 'row', label: 'fonds', value: '+30/min' },
    ]);
    expect(posterFor(view({ mode: 'mondiale' }), [hq], 'm-b-hq')!.lines).toEqual([]);
  });

  it('carries the research card my research centre runs, with its bar', () => {
    const hq = building('b-hq', 'researchCenter', 'r-plain', null, 1);
    const running = { card: 'armor', remainingMs: 16 * 3_600_000, since: LOADED_AT } as const;
    const poster = posterFor(
      view({
        mode: 'mondiale',
        me: {
          ...me,
          buildings: [{ id: 'b-hq', key: 'researchCenter', level: 1 }],
          research: { researched: [], running },
        } as never,
      }),
      [hq],
      'm-b-hq',
    )!;
    expect(poster.lines[0]).toMatchObject({ kind: 'row', label: 'recherche' });
    expect(poster.bar).toBeCloseTo(0, 2);
  });
});

describe('a mending pile', () => {
  it('says on its poster that it is mending', () => {
    const mending = {
      ...me,
      troops: me.troops.map((troop) => ({ ...troop, mending: true })),
    } as PlayerView['me'];
    const pile = {
      kind: 'stack',
      id: 'pile',
      lonLat: [0, 0],
      station: { kind: 'building', buildingId: 'b-mine' },
      stack: { infantry: 1 },
      place: 'garnison',
      plate: null,
      pieces: { groups: [], squad: false },
      ink: '#2f4f78',
    } as unknown as MapMarker;
    const poster = posterFor(view({ me: mending }), [pile], 'pile');
    expect(poster?.lines).toEqual([
      { kind: 'chip', label: 'soin', chip: 'reprend des forces', tone: 'ok' },
    ]);
  });
});
