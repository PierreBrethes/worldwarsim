import { describe, expect, it } from 'vitest';
import { cueOf, litStepOf, shownStepOf, stepsDoneIn } from './first-steps';
import type { ArcView, PlayerView, TroopView } from './player-view';

const at = { kind: 'building', buildingId: 'HQ' } as const;
const brussels = { id: 'O-1', lonLat: [4.35, 50.85], depot: { food: 0 } } as never;

const view = (
  me: Partial<PlayerView['me']> = {},
  arcs: ReadonlyArray<Partial<ArcView>> = [],
  rest: Partial<PlayerView> = {},
): PlayerView =>
  ({
    arcs,
    journal: [],
    mode: 'mondiale',
    season: { outcome: { concludedAt: null } },
    firstSteps: { done: [], shown: 'open' },
    me: {
      hqLevel: 0,
      defeated: false,
      buildings: [{ id: 'HQ', key: 'hq' }],
      troops: [],
      outposts: [],
      recruiting: [],
      research: { researched: [], running: null, queue: [] },
      ...me,
    },
    ...rest,
  }) as unknown as PlayerView;

const troop = (over: Partial<TroopView>): TroopView =>
  ({ id: 'T-1', role: 'infantry', tier: 1, stationedAt: at, ...over }) as TroopView;

describe('stepsDoneIn', () => {
  it('reads nothing on a new place, nor on the gift company and truck at its headquarters', () => {
    expect(stepsDoneIn(view())).toEqual([]);
    const gifts = [troop({}), troop({ id: 'T-2', role: 'landTransport' })];
    expect(stepsDoneIn(view({ hqLevel: 1, troops: gifts }))).toEqual(['hq']);
  });

  it('reads a harvest off a tour that stops at an exploitation with a heap, never a foundation', () => {
    const tour = (id: string) => ({ stops: [{ kind: 'site', id }] }) as never;
    const buildings = [
      { id: 'F-1', key: 'farm', heap: { amount: 0, cap: 0, resource: 'food' } },
      { id: 'F-2', key: 'farm', heap: { amount: 10, cap: 288, resource: 'food' } },
    ] as never;
    const truck = (id: string) => troop({ role: 'landTransport', tour: tour(id) });
    expect(stepsDoneIn(view({ buildings, troops: [truck('F-1')] }))).not.toContain('harvest');
    expect(stepsDoneIn(view({ buildings, troops: [truck('F-2')] }))).toContain('harvest');
  });

  it('reads each gesture off what is under way', () => {
    expect(
      stepsDoneIn(
        view(
          {
            recruiting: ['B-1'],
            research: { researched: [], running: {} as never, queue: [] },
            troops: [troop({})],
          },
          [{ state: 'mine', type: 'march', troopIds: ['T-1'], delivery: true }],
        ),
      ),
    ).toEqual(['move', 'form', 'research', 'deliver']);
  });

  it('reads them off the traces they leave, for a place already played', () => {
    expect(
      stepsDoneIn(
        view({
          troops: [troop({ stationedAt: { kind: 'outpost', outpostId: 'O-1' } })],
          research: { researched: ['armor'] as never, running: null, queue: [] },
        }),
      ),
    ).toEqual(['move', 'research']);
    expect(stepsDoneIn(view({ troops: [troop({ role: 'armor' })] }))).toEqual(['form']);
    const trucks = [troop({ role: 'landTransport' }), troop({ id: 'T-2', role: 'landTransport' })];
    expect(stepsDoneIn(view({ troops: trucks }))).toEqual(['form']);
    expect(
      stepsDoneIn(view({ outposts: [{ ...(brussels as object), depot: { food: 5 } } as never] })),
    ).toEqual(['deliver']);
    expect(
      stepsDoneIn(view({}, [], { journal: [{ kind: 'supplyDelivered', delivered: {} }] as never })),
    ).toEqual(['deliver']);
    /** Le retour d'une tournée qui ramasse se dit aussi `supplyDelivered`, sans charge livrée. */
    expect(stepsDoneIn(view({}, [], { journal: [{ kind: 'supplyDelivered' }] as never }))).toEqual(
      [],
    );
    expect(stepsDoneIn(view({}, [], { journal: [{ kind: 'supply' }] as never }))).toEqual([]);
  });

  it('takes no march for a delivery unless the server says it is one', () => {
    expect(
      stepsDoneIn(
        view({ outposts: [brussels] }, [{ state: 'mine', type: 'outpost', troopIds: ['T-1'] }]),
      ),
    ).toEqual(['move']);
  });
});

describe('litStepOf and shownStepOf', () => {
  it('lights the first step not done, whatever order they were done in', () => {
    expect(litStepOf(['move', 'hq'])).toBe('harvest');
    expect(litStepOf(['hq', 'move', 'harvest', 'form', 'research', 'deliver'])).toBeNull();
  });

  it('shows no step once passed, in a Blitz, or to an observer', () => {
    expect(shownStepOf(view())).toBe('hq');
    expect(shownStepOf(view({}, [], { firstSteps: { done: [], shown: 'skipped' } }))).toBeNull();
    expect(shownStepOf(view({}, [], { mode: 'blitz' }))).toBeNull();
    expect(shownStepOf(view({ defeated: true }))).toBeNull();
  });

  /** Sans QG, les pas du lancement se taisent : la relève tient « à faire » (ADR 0048, #739). */
  it('shows no step while his headquarters waits to be raised', () => {
    const done = { firstSteps: { done: ['hq' as const], shown: 'open' as const } };
    expect(shownStepOf(view({ hqFellAt: 0, buildings: [] }, [], done))).toBeNull();
    expect(shownStepOf(view({ hqFellAt: null, buildings: [] }, [], done))).toBe('move');
  });
});

describe('cueOf', () => {
  it('sends the headquarters to the tile rack', () => {
    expect(cueOf('hq', view())).toEqual({ kind: 'rack', rack: 'tiles', say: 'hq', tile: 'hq' });
  });

  it('points at a standing piece to lift, never one already marching', () => {
    const marching = troop({ id: 'T-1' });
    const standing = troop({ id: 'T-2', stationedAt: { kind: 'point', lonLat: [1, 2] } as never });
    expect(
      cueOf('move', view({ troops: [marching, standing] }, [{ state: 'mine', troopIds: ['T-1'] }])),
    ).toEqual({ kind: 'map', station: standing.stationedAt, say: 'move' });
    expect(cueOf('move', view())).toBeNull();
  });

  /** #163 : on forme en sélectionnant le site sur la carte, la bande montre alors ses cartes. */
  it('asks for a projection site, then points at it on the map', () => {
    expect(cueOf('form', view())).toEqual({
      kind: 'rack',
      rack: 'tiles',
      say: 'tiles',
      tile: 'barracks',
    });
    expect(cueOf('form', view({ buildings: [{ id: 'B-1', key: 'port' } as never] }))).toEqual({
      kind: 'map',
      station: { kind: 'building', buildingId: 'B-1' },
      say: 'pieces',
    });
  });

  it('asks for a research centre before the tree', () => {
    expect(cueOf('research', view())).toEqual({
      kind: 'rack',
      rack: 'tiles',
      say: 'center',
      tile: 'researchCenter',
    });
    expect(
      cueOf(
        'research',
        view({ buildings: [{ id: 'C-1', key: 'researchCenter', level: 1 } as never] }),
      ),
    ).toEqual({ kind: 'rack', rack: 'research', say: 'research', tile: 'researchCenter' });
  });

  it('asks for an exploitation that heaps, then points at the truck', () => {
    const farm = { id: 'F-2', key: 'farm', heap: { amount: 0, cap: 288, resource: 'food' } };
    expect(cueOf('harvest', view())).toEqual({
      kind: 'rack',
      rack: 'tiles',
      say: 'exploitation',
      tile: 'farm',
    });
    expect(
      cueOf(
        'harvest',
        view({
          buildings: [farm, { id: 'HQ', key: 'hq' }] as never,
          troops: [troop({ role: 'landTransport' })],
        }),
      ),
    ).toEqual({ kind: 'map', station: at, say: 'harvest' });
    // Formé à la caserne, il en part en tournée quand un QG la boucle (28/11) ; sans QG ni
    // entrepôt, la bulle le renvoie à un point de chargement.
    const barracks = { kind: 'building', buildingId: 'B-1' } as const;
    const formed = troop({ role: 'landTransport', stationedAt: barracks });
    const barracksSite = { id: 'B-1', key: 'barracks', point: [2, 48] };
    const sites = [farm, barracksSite, { id: 'HQ', key: 'hq', point: [2.3, 48.8] }] as never;
    expect(cueOf('harvest', view({ buildings: sites, troops: [formed] }))).toEqual({
      kind: 'map',
      station: barracks,
      say: 'harvest',
    });
    expect(
      cueOf('harvest', view({ buildings: [farm, barracksSite] as never, troops: [formed] })),
    ).toEqual({ kind: 'map', station: barracks, say: 'toLoading' });
    expect(cueOf('harvest', view({ buildings: [farm as never] }))).toEqual({
      kind: 'rack',
      rack: 'tiles',
      say: 'tiles',
      tile: 'barracks',
    });
  });

  it('founds an outpost first, then points at a transport or at the barracks that forms one', () => {
    expect(cueOf('deliver', view({ troops: [troop({})] }))).toEqual({
      kind: 'map',
      station: at,
      say: 'outpost',
    });
    expect(cueOf('deliver', view({ outposts: [brussels] }))).toEqual({
      kind: 'rack',
      rack: 'tiles',
      say: 'tiles',
      tile: 'barracks',
    });
    expect(
      cueOf(
        'deliver',
        view({ outposts: [brussels], buildings: [{ id: 'B-1', key: 'barracks' } as never] }),
      ),
    ).toEqual({ kind: 'map', station: { kind: 'building', buildingId: 'B-1' }, say: 'truck' });
    expect(
      cueOf('deliver', view({ outposts: [brussels], troops: [troop({ role: 'landTransport' })] })),
    ).toEqual({ kind: 'map', station: at, say: 'load' });
  });
});
