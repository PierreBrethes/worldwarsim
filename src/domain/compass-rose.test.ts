import { theatreById } from './theatres';
import { describe, expect, it } from 'vitest';
import { compassOf, type CompassTarget } from './compass-rose';
import { BUILDINGS, RESOURCES, type BuildingKey } from './ids';
import type { BuildSpec, Cost, PlayerView, TroopStation } from './player-view';
import { fr } from '../i18n/fr';

const view = {
  season: { hqCaptureHours: 12 },
  captures: [],
  objectives: [],
  me: {
    nation: 'france',
    slots: { total: 4, used: 1 },
    troops: [],
    outposts: [
      {
        id: 'AP-01',
        hostCountry: 'NOR',
        lonLat: [0, 0],
        regionId: 'NOR-1',
        serving: false,
        level: 1,
        standsAt: null,
        garrison: 4,
        disabledMinutesLeft: null,
        isMine: true,
        nextLevelCost: { steel: 90 },
        nextLevelMinutes: 90,
        atMaxLevel: false,
      },
    ],
    hqLevel: 1,
    foundation: [],
    buildings: [],
    // Only home ground travels in the view: a region absent from it is a region the player
    // has no business building on, which is what the enemy-region test leans on.
    regions: [
      {
        id: 'FRA-5333',
        name: 'Paris',
        deposit: null,
        coastal: false,
        buildings: [],
        site: { outpostId: null },
      },
      {
        id: 'FRA-9999',
        name: 'Nord',
        deposit: 'coal',
        coastal: true,
        buildings: [{ key: 'mine', level: 1 }],
        site: { outpostId: null },
      },
    ],
    construction: null,
    constructionQueue: [],
    resources: Object.fromEntries(
      RESOURCES.map((key) => [key, { stock: 1000, ratePerHour: 0, cap: 1000 }]),
    ),
  },
  buildCatalog: Object.fromEntries(
    BUILDINGS.map((key) => [key, { cost: { steel: 10 }, minutes: 20, lockedBy: null }]),
  ) as Record<BuildingKey, BuildSpec>,
  outpostFoundation: { cost: { steel: 65, coal: 20 }, minutes: 65 },
  arcs: [],
  camps: [],
  surveyedOutposts: [],
  /** Un relevé d'installation en Aragon : c'est lui qui ouvre « attaquer » sur ce sol-là. */
  surveyedInstallations: [
    { id: 'mine-enemy', key: 'mine', regionId: 'ESP-1234' },
    { id: 'well-enemy', key: 'oilWell', regionId: 'ROU-310' },
  ],
  loadedAt: 0,
  mode: 'mondiale',
  opponents: [{ nation: 'italy' }, { nation: 'ussr' }],
} as unknown as PlayerView;

const labelsOf = (target: CompassTarget) =>
  compassOf(target, view)?.actions.map((action) => action.label) ?? null;

/**
 * **« Voir le pays » est retiré** (décision Pierre, 31/08) : il doublait le clic gauche, qui
 * sélectionne déjà ce qu'il touche. La rose ne s'ouvre donc plus que là où il y a quelque chose
 * à faire — bâtir, fonder, marcher — et reste close partout ailleurs.
 */
describe('radial menu', () => {
  it('stays shut on a country, mine or not — nothing is done to a whole country', () => {
    expect(compassOf({ kind: 'country', country: 'FRA' }, view)).toBeNull();
    expect(compassOf({ kind: 'country', country: 'ITA' }, view)).toBeNull();
    expect(compassOf({ kind: 'country', country: 'NOR' }, view)).toBeNull();
  });

  /**
   * A column in flight is observed and never commanded: no handler exists to redirect it — that
   * is the check. It carries no address either, so nothing can be founded under it.
   */
  it('offers no order on a movement in flight', () => {
    expect(
      compassOf(
        {
          kind: 'force',
          ground: 'land',
          id: 'stack-home',
          country: 'FRA',
          name: '24 INF · 6 BLD',
          headcount: 30,
          station: null,
          regionId: null,
        },
        view,
      ),
    ).toBeNull();
  });

  it('stays shut on a force with no land under it — nothing left to offer', () => {
    expect(
      labelsOf({
        kind: 'force',
        ground: 'land',
        id: 'stack-sea',
        country: null,
        name: '12 ESC',
        headcount: 12,
        station: null,
        regionId: null,
      }),
    ).toBeNull();
  });

  /** **Bâtir ne passe plus par la rose** (retour du 22/10) : sur une région à soi où il n'y a rien
   *  d'autre à faire, la rose n'a aucune branche et ne s'ouvre pas. */
  it('stays shut on one of my regions, whatever can go up there', () => {
    expect(labelsOf({ kind: 'region', id: 'FRA-5333', name: 'Paris', country: 'FRA' })).toBeNull();
    expect(labelsOf({ kind: 'region', id: 'FRA-9999', name: 'Nord', country: 'FRA' })).toBeNull();
    expect(labelsOf({ kind: 'region', id: 'ITA-5422', name: 'Roma', country: 'ITA' })).toBeNull();
  });

  /** **Un point adverse ne se fait rien au repos** (décision du 31/08, inchangée le 16/09) : il
   *  n'est pas à nous, et le clic droit y reste inerte comme sur un pays. */
  it('stays shut on an outpost that is not mine', () => {
    expect(
      compassOf(
        { kind: 'outpost', id: 'AP-99', hostCountry: 'NOR', name: 'relais', coastal: false },
        view,
      ),
    ).toBeNull();
  });
});

/**
 * **Un point à soi se commande au clic droit** (décision de Pierre, 16/09, Registre 27). Le
 * panneau de garnison garde ses portes : la rose en ajoute une, du nord dans le sens des
 * aiguilles — élever, les deux métiers, démanteler.
 */
describe('my own outpost, unarmed', () => {
  const mine: CompassTarget = {
    kind: 'outpost',
    id: 'AP-01',
    hostCountry: 'NOR',
    name: 'relais',
    coastal: false,
  };
  const withOutpost = (changes: Record<string, unknown>) =>
    ({
      ...view,
      me: { ...view.me, outposts: [{ ...view.me.outposts[0], ...changes }] },
    }) as unknown as PlayerView;

  /** **L'élévation au niveau 2 porte le choix** (ADR 0037 §3) : trois branches, un geste, un
   *  chantier ; puis le démantèlement. */
  it('offers the raise to level 2 as three specialties, then the dismantling', () => {
    const compass = compassOf(mine, view);
    expect(compass?.actions.map((action) => action.key)).toEqual([
      'raiseOutpost',
      'raiseOutpost',
      'raiseOutpost',
      'dismantle',
    ]);
    expect(compass?.actions.map((action) => action.label)).toEqual([
      'monter · magasin',
      'monter · guet',
      'monter · fort',
      'démanteler',
    ]);
    expect(
      compass?.actions.map((action) => (action.key === 'raiseOutpost' ? action.specialty : null)),
    ).toEqual(['store', 'lookout', 'fort', null]);
    expect(compass?.kicker).toBe('mon avant-poste · niveau 1');
  });

  /** Au niveau 2 le métier est choisi : le niveau 3 le garde, une seule branche le monte. */
  it('raises a level-2 point by a single branch, keeping its specialty', () => {
    const compass = compassOf(mine, withOutpost({ level: 2, specialty: 'store' }));
    expect(compass?.actions.map((action) => action.label)).toEqual(['monter', 'démanteler']);
  });

  /** **Servir une colonne retient aussi le démantèlement** : on ne retire pas la route sous les
   *  pieds d'une marche dont l'allure est déjà payée. */
  it('withdraws the dismantling while a column leans on the point', () => {
    const sealed = compassOf(mine, withOutpost({ serving: true }));
    expect(sealed?.actions.some((action) => action.key === 'dismantle')).toBe(false);
    expect(sealed?.refusal).toBe(
      'une colonne marche dans la portée de ce point — il ne se démantèle pas sous elle',
    );
  });

  it('draws no raise at the maximum level, and keeps the rest', () => {
    const topped = compassOf(mine, withOutpost({ level: 3, atMaxLevel: true }));
    expect(topped?.actions.map((action) => action.key)).toEqual(['dismantle']);
    expect(topped?.refusal).toBe('Niveau maximal atteint (3).');
  });

  /** On ne monte pas un avant-poste sous le feu (3a) : la branche part, la phrase reste. */
  it('states the motive when the point is out of service', () => {
    const halted = compassOf(mine, withOutpost({ disabledMinutesLeft: 120 }));
    expect(halted?.actions.some((action) => action.key === 'raiseOutpost')).toBe(false);
    expect(halted?.refusal).toBe('Hors service : on ne monte pas un avant-poste sous le feu.');
  });

  /** **Un chantier n'a ni niveau à monter ni métier à régler** : il a une heure à attendre, et
   *  le panneau la porte. Il se démantèle pourtant — on retire alors une promesse. */
  it('offers nothing but the dismantling on a foundation still under construction', () => {
    const site = compassOf(mine, withOutpost({ standsAt: 5_000 }));
    expect(site?.actions.map((action) => action.key)).toEqual(['dismantle']);
  });
});

describe('in aim', () => {
  const column = {
    roles: ['infantry' as const],
    myRegionIds: new Set(['FRA-5333', 'FRA-9999']),
    myOutpostIds: new Set(['AP-01']),
    departureBuildings: new Set<BuildingKey>(['barracks']),
    afloat: false,
    coastal: false,
  };

  const aragon = {
    kind: 'point',
    lon: -0.9,
    lat: 41.6,
    regionId: 'ESP-1234',
    country: 'ESP',
    name: 'Aragón',
    ground: 'land',
    coastal: false,
  } as const;

  it('shows the marches and nothing else — no "view"', () => {
    const compass = compassOf(aragon, view, column);
    expect(compass?.actions.map((action) => action.key)).toEqual(['aim', 'aim']);
    expect(compass?.actions.map((action) => action.label)).toEqual(['marche', 'attaque']);
    expect(compass?.kicker).toBe('visée armée · 1 troupe');
  });

  /**
   * **On n'attaque que ce qu'on a relevé** (ADR 0024 §4) : sur un sol où le joueur n'a rien vu,
   * la branche n'existe pas. La marche reste offerte partout — l'agression à l'aveugle passe par
   * elle, et elle ne déclenche plus rien en arrivant (§3).
   */
  it('withholds the attack where the player has surveyed nothing', () => {
    const compass = compassOf({ ...aragon, regionId: 'ESP-0000' }, view, column);
    expect(compass?.actions.map((action) => action.label)).toEqual(['marche']);
    expect(compass?.refusal).toBeNull();
  });

  /** **Un camp relevé est une cible, et la seule branche est l'assaut** : on ne marche pas sur
   *  une force, on l'attaque — ou on la laisse. */
  it('offers the assault, and it alone, on a surveyed camp', () => {
    const compass = compassOf(
      { kind: 'camp', id: 'camp-1', point: [-0.9, 41.6], country: 'ESP', name: 'camp inconnu' },
      view,
      column,
    );
    expect(compass?.actions.map((action) => action.label)).toEqual(['attaque']);
    expect(compass?.actions[0]).toMatchObject({
      type: 'attack',
      aim: { kind: 'camp', campId: 'camp-1' },
    });
  });

  /**
   * **Un objectif neutre est une cible sans relevé** — c'est l'exception nommée de l'ADR 0024 §4,
   * et elle tient parce qu'il est public par nature. Une seule branche y mène.
   */
  it('offers the assault on a neutral objective, with no survey to show for it', () => {
    const compass = compassOf(
      {
        kind: 'objective',
        id: 'obj-1',
        point: [-0.9, 41.6],
        country: 'ESP',
        name: 'réserves abandonnées',
        tier: 'forces irrégulières légères',
      },
      view,
      column,
    );
    expect(compass?.actions.map((action) => action.label)).toEqual(['attaque']);
    expect(compass?.actions[0]).toMatchObject({
      type: 'attack',
      aim: { kind: 'objective', objectiveId: 'obj-1' },
    });
  });

  /** **Sans colonne armée, le motif tient la place de la branche** : ce qui manque est une
   *  colonne, pas un droit — et c'est la seule cible adverse qui parle au repos, parce qu'elle
   *  n'a rien à cacher. */
  it('says what is missing on an objective nobody is aiming at', () => {
    const compass = compassOf(
      {
        kind: 'objective',
        id: 'obj-1',
        point: [-0.9, 41.6],
        country: 'ESP',
        name: 'réserves abandonnées',
        tier: 'forces irrégulières légères',
      },
      view,
      null,
    );
    expect(compass?.actions).toEqual([]);
    expect(compass?.refusal).toBe(fr.objectives.needsAColumn);
  });

  it('carries the aim and the type on the action, priced in slots', () => {
    const compass = compassOf(aragon, view, column);
    expect(compass?.actions[1]).toMatchObject({
      pictogram: 'rifles',
      type: 'attack',
      aim: { kind: 'point', lon: -0.9, lat: 41.6 },
      cost: '1 slot · 3 libres',
    });
  });

  /** The plainest order, and the only one that asks nothing of the ground it goes to
   *  (ADR 0019 §7): it walks on my own soil exactly as on somebody else's. */
  it('offers the march on any point, priced like the rest', () => {
    const compass = compassOf(aragon, view, column);
    expect(compass?.actions[0]).toMatchObject({
      type: 'march',
      aim: { kind: 'point', lon: -0.9, lat: 41.6 },
      cost: '1 slot · 3 libres',
    });
  });

  /**
   * Contextual, never greyed out — and never mute either: on my own ground no branch is drawn,
   * and the rose says why instead of not opening (ADR 0019).
   */
  /**
   * **Une pile armée sur un point à soi n'a qu'une branche** (décision du 16/09) : entrer en
   * garnison. Ni l'attaque ni le raid — `FRIENDLY_TARGET` les refuse déjà — et aucune des
   * branches du repos : viser veut dire « celle-ci, et comment », rien d'autre.
   */
  it('offers the garrison, and it alone, on an outpost of mine', () => {
    const outpost = compassOf(
      { kind: 'outpost', id: 'AP-01', hostCountry: 'NOR', name: 'relais', coastal: false },
      view,
      column,
    );
    expect(outpost?.actions.map((action) => action.key)).toEqual(['aim']);
    expect(outpost?.actions[0]).toMatchObject({
      label: 'entrer en garnison',
      pictogram: 'doorway',
      type: 'march',
      aim: { kind: 'outpost', outpostId: 'AP-01' },
    });
    expect(outpost?.refusal).toBeNull();
  });

  /** **Livrer** (ADR 0028 §4) : un transport chargé lâché sur son point y livre d'abord ; Tab
   *  rend la garnison. Un dépôt plein le dit, et ne laisse pas entrer. */
  describe('a loaded transport over its outpost', () => {
    const trucking = { ...column, roles: ['landTransport' as const] };
    const withTruck = (depot: number) =>
      ({
        ...view,
        me: {
          ...view.me,
          troops: [
            {
              id: 'T1',
              role: 'landTransport',
              tier: 1,
              load: { ammunition: 60, oil: 0, coal: 0 },
              stationedAt: { kind: 'building', buildingId: 'HQ' },
            },
          ],
          outposts: view.me.outposts.map((outpost) => ({
            ...outpost,
            depot: { ammunition: depot, oil: 0, coal: 0 },
            depotCapacity: 400,
          })),
        },
      }) as unknown as PlayerView;
    const target = {
      kind: 'outpost',
      id: 'AP-01',
      hostCountry: 'NOR',
      name: 'relais',
      coastal: false,
    } as const;

    it('delivers on the spot from its own garrison, and no longer offers to enter it (#296)', () => {
      const here = { ...trucking, originId: 'AP-01' };
      const compass = compassOf(target, withTruck(0), here, null, 0, ['T1']);
      expect(compass?.actions.map((action) => action.key)).toEqual(['deliver']);
    });

    it('says it is already there when nothing is left to do on the spot', () => {
      const here = { ...column, originId: 'AP-01' };
      const compass = compassOf(target, withTruck(0), here, null, 0, []);
      expect(compass?.actions).toEqual([]);
      expect(compass?.refusal).toBe(fr.errors.ALREADY_HERE());
    });

    it('offers to deliver before the garrison', () => {
      const compass = compassOf(target, withTruck(0), trucking, null, 0, ['T1']);
      expect(compass?.actions.map((action) => action.key)).toEqual(['deliver', 'aim']);
    });

    it('says a full depot instead', () => {
      const compass = compassOf(target, withTruck(400), trucking, null, 0, ['T1']);
      expect(compass?.actions).toEqual([]);
      expect(compass?.refusal).toBe('le dépôt est plein : 400 au total');
    });

    /** **La tournée part d'un point de chargement** : au QG, elle s'ajoute à « livrer ». */
    const atHq = (depot: number) => {
      const base = withTruck(depot);
      return {
        ...base,
        me: { ...base.me, buildings: [{ id: 'HQ', key: 'hq', regionId: 'FRA-5333', level: 1 }] },
      } as unknown as PlayerView;
    };

    it('no longer offers to trace a tour: the transport sheet does (#551)', () => {
      expect(
        compassOf(target, atHq(0), trucking, null, 0, ['T1'])?.actions.map((action) => action.key),
      ).toEqual(['deliver', 'aim']);
      expect(compassOf(target, atHq(400), trucking, null, 0, ['T1'])?.actions).toEqual([]);
    });

    it('says a transport on tour takes no other order', () => {
      const base = atHq(0);
      const touring = {
        ...base,
        me: {
          ...base.me,
          troops: base.me.troops.map((troop) => ({
            ...troop,
            tour: {
              baseId: 'HQ',
              stops: [{ kind: 'depot', id: 'AP-01' }],
              waiting: null,
              recalled: false,
              skipped: [],
            },
          })),
        },
      } as unknown as PlayerView;
      const compass = compassOf(target, touring, trucking, null, 0, ['T1']);
      expect(compass?.actions).toEqual([]);
      expect(compass?.refusal).toBe('ce transport est en tournée : rappelez-le d’abord');
    });
  });

  /** **Le Prêt-bail** (ADR 0039 §3) : lâché sur un avant-poste étranger relevé, le transport
   *  américain chargé y livre ; toute autre nation s'y voit dire le refus avant le lâcher. */
  describe('a loaded transport over a surveyed foreign outpost', () => {
    const trucking = { ...column, roles: ['landTransport' as const] };
    const truck = {
      id: 'T1',
      role: 'landTransport',
      tier: 1,
      load: { ammunition: 60, oil: 0, coal: 0 },
      stationedAt: { kind: 'building', buildingId: 'HQ' },
    };
    const lent = (asset: string | null, ...others: object[]) =>
      ({
        ...view,
        me: { ...view.me, asset, troops: [truck, ...others] },
        surveyedOutposts: [
          { id: 'AP-FR', regionId: 'NOR-1', point: [10.2, 59.8], hostCountry: 'NOR' },
        ],
      }) as unknown as PlayerView;
    const target = {
      kind: 'outpost',
      id: 'AP-FR',
      hostCountry: 'NOR',
      name: 'avant-poste étranger',
      coastal: false,
    } as const;

    it('offers the American to deliver there, marching to the surveyed point', () => {
      const compass = compassOf(target, lent('lendLease'), trucking, null, 0, ['T1']);
      expect(compass?.actions[0]).toMatchObject({
        key: 'deliver',
        label: fr.compass.lendLease,
        lendLease: true,
        outpostId: 'AP-FR',
        aim: { kind: 'point', lon: 10.2, lat: 59.8 },
      });
    });

    it('says the refusal to every other nation, before the drop', () => {
      const compass = compassOf(target, lent('blitzkrieg'), trucking, null, 0, ['T1']);
      expect(compass?.actions.map((action) => action.key)).not.toContain('deliver');
      expect(compass?.refusal).toBe(fr.errors.FOREIGN_DEPOT());
    });

    it('refuses a column with a passenger aboard', () => {
      const rifles = { ...truck, id: 'I1', role: 'infantry', load: undefined, carriedBy: 'T1' };
      const compass = compassOf(target, lent('lendLease', rifles), trucking, null, 0, ['T1']);
      expect(compass?.refusal).toBe(fr.errors.LEND_LEASE_TRANSPORTS_ONLY());
    });

    it('keeps the capture of a truck that carries infantry, beside the refused delivery', () => {
      const rifles = { ...truck, id: 'I1', role: 'infantry', load: undefined, carriedBy: 'T1' };
      const carrying = { ...column, roles: ['landTransport' as const, 'infantry' as const] };
      const compass = compassOf(target, lent('lendLease', rifles), carrying, null, 0, ['T1']);
      expect(compass?.actions.map((action) => action.key)).toContain('capture');
      expect(compass?.refusal).toBe(fr.errors.LEND_LEASE_TRANSPORTS_ONLY());
    });
  });

  /** **Larguer** (ADR 0028 §4) : un avion chargé ne se pose qu'à une escale, mais il largue sur
   *  n'importe lequel de ses avant-postes, et sur une escouade isolée. */
  describe('a loaded plane', () => {
    const flying = {
      ...column,
      roles: ['airTransport' as const],
      departureBuildings: new Set<BuildingKey>(['airfield']),
    };
    const plane = {
      id: 'P1',
      role: 'airTransport',
      tier: 1,
      load: { ammunition: 60, oil: 0, coal: 0 },
      stationedAt: { kind: 'building', buildingId: 'AF' },
    };
    const lone = (anchored: boolean, rounds = 0) => ({
      id: 'S1',
      role: 'infantry',
      tier: 1,
      supplies: { rounds, fuel: 0 },
      stationedAt: {
        kind: 'point' as const,
        lonLat: [9, 52] as const,
        country: 'DEU',
        afloat: false,
        ground: 'land' as const,
        coastal: false,
      },
      ...(anchored ? { anchored: true } : {}),
    });
    const withTroops = (depotLevel: number, ...others: object[]) =>
      ({
        ...view,
        me: {
          ...view.me,
          troops: [plane, ...others],
          outposts: view.me.outposts.map((outpost) => ({
            ...outpost,
            level: depotLevel,
            depot: { ammunition: 0, oil: 0, coal: 0 },
            depotCapacity: 400,
          })),
        },
      }) as unknown as PlayerView;
    const outpost = {
      kind: 'outpost',
      id: 'AP-01',
      hostCountry: 'NOR',
      name: 'relais',
      coastal: false,
    } as const;
    const squad = {
      kind: 'force',
      id: 'S1-stack',
      ground: 'land',
      country: 'DEU',
      name: 'escouade',
      headcount: 1,
      station: lone(false).stationedAt,
      regionId: null,
    } as const;

    it('drops on an outpost with no airstrip, and delivers only on an air stop', () => {
      expect(
        compassOf(outpost, withTroops(1), flying, null, 0, ['P1'])?.actions.map(
          (action) => action.key,
        ),
      ).toEqual(['airdrop']);
      expect(
        compassOf(outpost, withTroops(2), flying, null, 0, ['P1'])?.actions.map(
          (action) => action.key,
        ),
      ).toEqual(['deliver', 'airdrop', 'aim']);
    });

    it('offers nothing when the march itself is illegal, nor in a Blitz, and says why on a mixed column', () => {
      const keys = (compass: ReturnType<typeof compassOf>) => compass?.actions.map((a) => a.key);
      const grounded = { ...flying, departureBuildings: new Set<BuildingKey>(['barracks']) };
      expect(keys(compassOf(outpost, withTroops(1), grounded, null, 0, ['P1']))).not.toContain(
        'airdrop',
      );
      // a Blitz serves no load: the plane carries nothing to drop
      const unloaded = { ...plane, load: undefined };
      const blitz = withTroops(1);
      (blitz.me.troops as unknown as object[])[0] = unloaded;
      expect(keys(compassOf(outpost, blitz, flying, null, 0, ['P1']))).not.toContain('airdrop');
      const truck = { id: 'T1', role: 'landTransport', tier: 1, stationedAt: plane.stationedAt };
      const mixed = withTroops(1, truck);
      expect(
        keys(
          compassOf(
            outpost,
            mixed,
            { ...flying, roles: ['airTransport', 'landTransport'] },
            null,
            0,
            ['P1', 'T1'],
          ),
        ),
      ).not.toContain('airdrop');
    });

    it('drops on a lone squad that lacks rounds, and says why not on an anchored or a full one', () => {
      const far = { kind: 'building', buildingId: 'AF' } as const;
      const at = (...troops: object[]) =>
        compassOf(squad, withTroops(1, ...troops), flying, far, 0, ['P1']);
      expect(at(lone(false))?.actions.map((action) => action.key)).toContain('airdrop');
      expect(at(lone(true))?.refusal).toBe(
        'cette escouade est ancrée : elle se recharge seule, sans paquet',
      );
      expect(at(lone(false, 3))?.refusal).toContain('rien à reprendre');
    });
  });

  /** **Un point adverse ne bouge pas** : la plate de visée d'aujourd'hui, assaut et raid, et pas
   *  de marche — on ne marche pas *sur* un point qu'on vient combattre. */
  it('keeps the assault and the raid on an outpost that is not mine, and adds capture', () => {
    const enemy = compassOf(
      { kind: 'outpost', id: 'AP-99', hostCountry: 'NOR', name: 'relais', coastal: false },
      view,
      column,
    );
    expect(enemy?.actions.map((action) => action.label)).toEqual([
      'attaque',
      'raid d’avant-poste',
      'capturer',
    ]);
  });

  /**
   * The server marches at a region or at an outpost. Beyond the regions' fade-in threshold the
   * map only knows the country, and no aim can be made of it — the player comes closer.
   */
  it('stays shut on a whole country', () => {
    expect(compassOf({ kind: 'country', country: 'ESP' }, view, column)).toBeNull();
  });

  /**
   * The rose reads `refusalOf` and nothing else: a shut gate empties the **marches** there too —
   * and a hull on a shore with no quay is exactly the column that cannot guess why. Depuis que le
   * leurre a quitté la plate, il ne reste que le motif — et c'est bien le cas que l'ADR 0019
   * voulait sortir du silence.
   */
  it('names the shut gate when the column cannot leave the ground it stands on', () => {
    const naval = { ...column, roles: ['cargo' as const] };
    const compass = compassOf(aragon, view, naval);
    expect(compass?.actions).toEqual([]);
    expect(compass?.refusal).toBe(
      'aucun port là d’où part la colonne — on n’embarque pas sans quai',
    );
  });

  /**
   * Several types refuse for several reasons and one sentence shows: the one about the column,
   * because the map already says the rest. Here the raid answers "an outpost and nothing else",
   * which the player reads off the map — the missing berths, he does not.
   */
  it('shows the motive that belongs to the column rather than to the target', () => {
    const unferried = { ...column, roles: ['infantry' as const, 'escort' as const] };
    const compass = compassOf(
      {
        kind: 'point',
        lon: -30,
        lat: 40,
        regionId: null,
        country: null,
        name: 'haute mer',
        ground: 'sea',
        coastal: false,
      },
      view,
      { ...unferried, departureBuildings: new Set<BuildingKey>(['port']) },
    );
    expect(compass?.actions).toEqual([]);
    expect(compass?.refusal).toBe('1 place à embarquer pour 0 à bord — il en manque 1');
  });

  /** **Malte et Naples avant la côte** (#224) : la grille y voit l'eau ouverte, l'atlas pas
   *  encore lu y verrait une plage ou la ville. Une coque comme une marche à pied attend la côte
   *  au lieu d'être refusée. */
  it('holds a hull order on open water until the coast is read', () => {
    const malta = {
      kind: 'point' as const,
      lon: 14.42,
      lat: 35.9,
      regionId: null,
      country: null,
      name: 'Malte',
      ground: 'sea' as const,
      coastal: false,
      coastPending: true,
    };
    const embarked = {
      ...column,
      roles: ['infantry' as const, 'cargo' as const],
      departureBuildings: new Set<BuildingKey>(['port']),
    };
    const held = compassOf(malta, view, embarked);
    expect(held?.actions).toEqual([]);
    expect(held?.refusal).toBe(fr.placing.coastPending);
    expect(held?.pending).toBe(true);
    const naples = { ...malta, lon: 14.25, lat: 40.84, name: 'Naples' };
    expect(compassOf(naples, view, column)).toMatchObject({
      actions: [],
      refusal: fr.placing.coastPending,
      pending: true,
    });
  });

  /** **Malte une fois la côte lue** (#224) : de la terre, mais aucune cellule de terre où la
   *  route à pied aboutirait. La rose le dit avant le geste, du mot du serveur ; la colonne
   *  embarquée, elle, y débarque. */
  it('offers no walk to Malta, and keeps the landing of an embarked column', () => {
    const malta = {
      kind: 'point' as const,
      lon: 14.42,
      lat: 35.9,
      regionId: null,
      country: 'MLT',
      name: 'Malte',
      ground: 'land' as const,
      coastal: true,
      walkable: false,
    };
    const onFoot = compassOf(malta, view, column);
    expect(onFoot?.actions.filter((action) => action.key === 'aim')).toEqual([]);
    expect(onFoot?.refusal).toBe(fr.errors.NO_FOOTING());
    const embarked = {
      ...column,
      roles: ['infantry' as const, 'cargo' as const],
      departureBuildings: new Set<BuildingKey>(['port']),
    };
    expect(compassOf(malta, view, embarked)?.actions.some((action) => action.key === 'aim')).toBe(
      true,
    );
  });

  /** **Un camp relevé sur Malte** (#224) : la même cellule que la visée d'un point, le même
   *  refus — une colonne à pied ne s'y voit offrir aucun ordre. */
  it('offers a column on foot nothing against a camp on Malta', () => {
    const camp = {
      kind: 'camp' as const,
      id: 'camp-malte',
      point: [14.42, 35.9] as const,
      country: 'MLT',
      name: 'camp relevé',
      ground: 'land' as const,
      coastal: true,
      walkable: false,
    };
    const onFoot = compassOf(camp, view, column);
    expect(onFoot?.actions.filter((action) => action.key === 'aim')).toEqual([]);
    expect(onFoot?.refusal).toBe(fr.errors.NO_FOOTING());
  });

  it('opens the same fan for that column once a port stands there', () => {
    const naval = {
      ...column,
      roles: ['cargo' as const],
      departureBuildings: new Set<BuildingKey>(['port']),
    };
    const compass = compassOf({ ...aragon, coastal: true }, view, naval);
    expect(compass?.actions.map((action) => action.label)).toEqual(['marche', 'attaque']);
  });

  /** Aiming, the map hands back a place at every scale: a region is never a target of its own,
   *  and founding does not go through the rose at all any more. */
  it('offers nothing on a region target — the fan only aims at places', () => {
    expect(
      compassOf({ kind: 'region', id: 'ESP-1234', name: 'Aragón', country: 'ESP' }, view, column),
    ).toBeNull();
  });

  it('offers plunder or sabotage on the exact surveyed installation', () => {
    const warehouse = compassOf(
      {
        kind: 'installation',
        id: 'warehouse-enemy',
        key: 'warehouse',
        regionId: 'ROU-310',
        name: 'Entrepôt',
      },
      view,
      column,
    );
    expect(warehouse?.actions).toEqual([
      expect.objectContaining({
        key: 'plunder',
        label: 'piller',
        buildingId: 'warehouse-enemy',
        aim: { kind: 'building', buildingId: 'warehouse-enemy', key: 'warehouse' },
      }),
      expect.objectContaining({ key: 'capture' }),
    ]);

    const producer = compassOf(
      {
        kind: 'installation',
        id: 'mine-enemy',
        key: 'mine',
        regionId: 'ROU-310',
        name: 'Mine',
      },
      view,
      column,
    );
    expect(producer?.actions[0]).toMatchObject({ key: 'plunder', label: 'saboter' });
  });

  /** **Frapper** (ADR 0046) : la branche des bombardiers sur un bâtiment relevé, refus du serveur. */
  describe('strike', () => {
    const airfield = new Set<BuildingKey>(['airfield']);
    const bombers = {
      ...column,
      roles: ['bomber' as const, 'fighter' as const],
      departureBuildings: airfield,
    };
    const mine = {
      kind: 'installation' as const,
      id: 'mine-enemy',
      key: 'mine' as const,
      regionId: 'ROU-310',
      name: 'Mine',
    };

    it('offers a strike to bombers on a surveyed building, and nothing of plunder', () => {
      const fan = compassOf(mine, view, bombers);
      expect(fan?.actions).toEqual([
        expect.objectContaining({
          key: 'strike',
          label: fr.compass.strike,
          buildingId: 'mine-enemy',
          aim: { kind: 'building', buildingId: 'mine-enemy', key: 'mine' },
        }),
      ]);
    });

    it('strikes a barracks, an airfield, a port, a headquarters and a research centre too — where plunder stops', () => {
      for (const key of ['barracks', 'airfield', 'port', 'hq', 'researchCenter'] as const) {
        const fan = compassOf({ ...mine, key }, view, bombers);
        expect(fan?.actions.map((action) => action.key)).toContain('strike');
      }
    });

    it('says the server refusal when the departure holds no aerodrome', () => {
      const fan = compassOf(mine, view, { ...bombers, departureBuildings: new Set() });
      expect(fan?.actions).toEqual([]);
      expect(fan?.refusal).toBe(fr.errors.NO_AIRFIELD_AT_DEPARTURE());
    });

    it('says a disabled aerodrome lets nothing leave', () => {
      const fan = compassOf(mine, view, { ...bombers, disabledDoors: airfield });
      expect(fan?.refusal).toBe(fr.errors.BUILDING_DISABLED({}));
    });

    it('says an escort of anything but fighters is refused', () => {
      const fan = compassOf(mine, view, { ...bombers, roles: ['bomber', 'infantry'] });
      expect(fan?.actions.map((action) => action.key)).not.toContain('strike');
    });

    it('does not tell a column without bombers about strikes', () => {
      const fan = compassOf(mine, view, { ...column, roles: ['fighter'] });
      expect(fan?.actions).toEqual([]);
      expect(fan?.refusal).not.toBe(fr.errors.STRIKE_NEEDS_BOMBER());
    });

    it('offers no strike in a Blitz', () => {
      const fan = compassOf(mine, { ...view, mode: 'blitz' }, bombers);
      expect(fan?.actions.map((action) => action.key)).not.toContain('strike');
    });
  });

  it('tells the plunderer what the warehouse of the holder of Dakar spares', () => {
    const dakar = {
      ...view,
      surveyedInstallations: [
        { id: 'warehouse-dakar', key: 'warehouse', regionId: 'ROU-310', spared: 600 },
      ],
    } as unknown as PlayerView;
    const fan = (id: string, source: PlayerView) =>
      compassOf(
        { kind: 'installation', id, key: 'warehouse', regionId: 'ROU-310', name: 'Entrepôt' },
        source,
        column,
      )?.actions[0];
    expect(fan('warehouse-dakar', dakar)).toMatchObject({
      key: 'plunder',
      consequence: expect.stringContaining('600'),
    });
    expect(fan('warehouse-enemy', dakar)?.consequence).not.toContain('Dakar');
  });

  it('offers capture but no plunder on a Blitz neutral', () => {
    const city = compassOf(
      { kind: 'installation', id: 'city-1', key: 'city', regionId: 'ROU-310', name: 'Ville' },
      { ...view, mode: 'blitz' },
      column,
    );
    expect(city?.actions.map((action) => action.key)).toEqual(['capture']);
  });

  it('offers capture of a Blitz headquarters, twice as long as a building (B10)', () => {
    const hq = compassOf(
      { kind: 'installation', id: 'hq-enemy', key: 'hq', regionId: 'ROU-310', name: 'QG' },
      { ...view, mode: 'blitz' },
      {
        ...column,
        blitz: {
          theatre: theatreById('europe')!,
          reloading: false,
          occupiedBuildingIds: new Set<string>(),
        },
      },
    );
    expect(hq?.actions).toEqual([
      expect.objectContaining({ key: 'capture', consequence: expect.stringContaining('00:04:48') }),
    ]);
  });

  it('offers capture on a surveyed installation, with its duration at full strength', () => {
    const barracks = compassOf(
      {
        kind: 'installation',
        id: 'barracks-enemy',
        key: 'barracks',
        regionId: 'ROU-310',
        name: 'Caserne',
      },
      view,
      column,
    );
    expect(barracks?.actions).toEqual([
      expect.objectContaining({
        key: 'capture',
        label: 'capturer',
        target: { kind: 'building', id: 'barracks-enemy' },
        consequence: expect.stringContaining('06:00:00'),
      }),
    ]);
  });

  /** **Un point stratégique se vise sans relevé** (P2) : la rose offre sa capture, six heures à
   *  pleine force ; à son teneur, rien à prendre. */
  it('offers the capture of a strategic point, and not to its holder', () => {
    const point = {
      id: 'point-lisbon',
      key: 'lisbon' as const,
      regionId: 'PRT-746',
      point: [-9.14, 38.72] as const,
      holder: null,
      heldSince: null,
      mine: false,
      contested: false,
      longest: null,
    };
    const target = {
      kind: 'strategic' as const,
      id: point.id,
      point: point.point,
      country: 'PRT',
      name: 'Lisbonne',
    };
    const neutral = compassOf(target, { ...view, strategicPoints: [point] }, column);
    expect(neutral?.actions).toContainEqual(
      expect.objectContaining({
        key: 'capture',
        target: { kind: 'point', id: 'point-lisbon' },
        consequence: expect.stringContaining('06:00:00'),
      }),
    );
    const held = { ...point, holder: { nation: 'france', heldMs: 0 }, mine: true };
    const mine = compassOf(target, { ...view, strategicPoints: [held] }, column);
    expect(mine?.actions.some((action) => action.key === 'capture')).toBe(false);
  });

  /** **Une armée affamée ne capture plus** (ADR 0044, #622) : la branche disparaît de la rose et
   *  son motif est dit, par la fonction que le serveur relit. */
  it('draws no capture branch for a hungry column, and says why', () => {
    const target = {
      kind: 'installation' as const,
      id: 'barracks-enemy',
      key: 'barracks' as const,
      regionId: 'ROU-310',
      name: 'Caserne',
    };
    const hungry = compassOf(target, view, { ...column, starving: true });
    expect(hungry?.actions.some((action) => action.key === 'capture')).toBe(false);
    expect(hungry?.refusal).toBe(fr.errors.CAPTURE_STARVING());
    expect(compassOf(target, view, column)?.actions.map((action) => action.key)).toContain(
      'capture',
    );
  });

  it('announces the duration at the strength the column really has', () => {
    const worn = compassOf(
      {
        kind: 'installation',
        id: 'barracks-enemy',
        key: 'barracks',
        regionId: 'ROU-310',
        name: 'Caserne',
      },
      view,
      { ...column, captureRate: 0.5 },
    );
    expect(worn?.actions[0]).toMatchObject({
      key: 'capture',
      consequence: expect.stringContaining('12:00:00'),
    });
  });

  /** La rose dit avant l'envoi ce que fait la chute, à la durée du salon : en Mondiale le tombé
   *  reste en guerre et relève (ADR 0048), en Blitz il est éliminé (B10). */
  it('offers to capture a headquarters, saying what its fall does in each mode', () => {
    const target = {
      kind: 'installation',
      id: 'hq-enemy',
      key: 'hq',
      regionId: 'ROU-310',
      name: 'QG',
    } as const;
    const hq = compassOf(target, view, column);
    expect(hq!.actions[0]).toMatchObject({ key: 'capture' });
    expect(hq!.actions[0]!.consequence).toContain('12:00:00');
    expect(hq!.actions[0]!.consequence).not.toContain('éliminé');
    expect(hq!.actions[0]!.consequence).toContain('relève');
    const blitz = compassOf(target, { ...view, mode: 'blitz' }, column);
    expect(blitz?.actions[0]?.consequence).toContain('éliminé');
  });

  it('offers collection only on the selected private sighting and with free capacity', () => {
    const target = {
      kind: 'loot' as const,
      id: 'sighting-1',
      point: [12.4, 44.2] as const,
      current: false,
      seenAt: 123,
    };
    expect(compassOf(target, view, column, null, 20)?.actions[0]).toMatchObject({
      key: 'collect',
      label: 'ramasser',
      sightingId: 'sighting-1',
    });
    expect(compassOf(target, view, column, null, 0)).toMatchObject({
      actions: [],
      refusal: 'aucune capacité libre pour ramener ce butin',
    });
  });
});

/**
 * The defect ADR 0019 names: zoomed out no region is drawn, so the aim used to find a country
 * and answer nothing. A point is a place at every scale, which is what closes it.
 */
describe('aiming at a point', () => {
  const column = {
    roles: ['infantry' as const],
    myRegionIds: new Set(['FRA-5333']),
    myOutpostIds: new Set(['AP-01']),
    departureBuildings: new Set<BuildingKey>(['barracks']),
    afloat: false,
    coastal: false,
  };

  /** Au dézoom la carte ne dessine aucune région, donc le relevé ne répond pas : la marche
   *  reste, l'assaut se retire — on n'attaque que ce qu'on a vu (ADR 0024 §4). */
  it('opens a fan with no region under it at all — zoomed out, or at sea', () => {
    const compass = compassOf(
      {
        kind: 'point',
        lon: 25.2,
        lat: 44.6,
        regionId: null,
        country: 'ROU',
        name: 'Roumanie',
        ground: 'land',
        coastal: false,
      },
      view,
      column,
    );
    expect(compass?.actions.map((action) => action.label)).toEqual(['marche']);
  });

  /**
   * The criterion of ADR 0019 §1: aiming at a point gives a point, at every scale — and nothing
   * else. The region drawn under the click is no aim of its own since founding stopped being a
   * march: what is left aims at places.
   */
  it('marches at the point and never at the region drawn under it', () => {
    const compass = compassOf(
      {
        kind: 'point',
        lon: 25.2,
        lat: 44.6,
        regionId: 'ROU-310',
        country: 'ROU',
        name: 'Prahova',
        ground: 'land',
        coastal: false,
      },
      view,
      column,
    );
    expect(compass?.actions.map((action) => action.label)).toEqual(['marche', 'attaque']);
    expect(compass?.actions[0]).toMatchObject({ aim: { kind: 'point', lon: 25.2, lat: 44.6 } });
    expect(
      compass?.actions.some((action) => action.key === 'aim' && action.aim.kind === 'region'),
    ).toBe(false);
  });

  it('refuses infantry over water, where no country answers', () => {
    const compass = compassOf(
      {
        kind: 'point',
        lon: -30,
        lat: 40,
        regionId: null,
        country: null,
        name: 'haute mer',
        ground: 'sea',
        coastal: false,
      },
      view,
      column,
    );
    expect(compass?.actions).toEqual([]);
    expect(compass?.refusal).toBe(
      'une troupe terrestre doit viser la terre — embarquez-la pour traverser la mer',
    );
  });

  /**
   * The acceptance criterion of ADR 0019's second prompt: aiming from a zoomed-out board, at a
   * scale where no region is drawn, always answers something. Branches or motive, never silence.
   */
  it('answers a naval column standing on a portless shore, motive in hand', () => {
    const naval = { ...column, roles: ['cargo' as const] };
    const compass = compassOf(
      {
        kind: 'point',
        lon: 25.2,
        lat: 44.6,
        regionId: null,
        country: 'ROU',
        name: 'Roumanie',
        ground: 'land',
        coastal: false,
      },
      view,
      naval,
    );
    expect(compass).not.toBeNull();
    /** Branches or motive, never silence. Ici, le motif. */
    expect(compass?.actions).toEqual([]);
    expect(compass?.refusal).toBe(
      'aucun port là d’où part la colonne — on n’embarque pas sans quai',
    );
  });
});

/**
 * **Fonder est passé au clic droit** (décision Pierre, 29/08) : le geste a quitté la fenêtre de
 * garnison, qui sert à composer une pile et non à donner un ordre. La branche vit sur la pile
 * elle-même, parce qu'on fonde où l'on se tient (ADR 0019 §1).
 */
describe('boarding a transport from the map (révision de l’ADR 0025, 15/10)', () => {
  const beach = {
    kind: 'point',
    lonLat: [142.1, 47],
    country: 'RUS',
    afloat: false,
    ground: 'land',
    coastal: true,
  } as const;
  const origin = { ...beach, lonLat: [142.3, 47] } as const;
  const target = {
    kind: 'force',
    id: 'cargo-stack',
    ground: 'land',
    country: 'RUS',
    name: 'cargo',
    headcount: 1,
    station: beach,
    regionId: 'RUS-2616',
  } as const;
  const column = {
    roles: ['infantry' as const],
    myRegionIds: new Set<string>(),
    myOutpostIds: new Set<string>(),
    departureBuildings: new Set<BuildingKey>(),
    afloat: false,
    coastal: false,
  };
  const europe = theatreById('europe')!;
  const blitz = {
    ...column,
    blitz: { theatre: europe, reloading: false, occupiedBuildingIds: new Set<string>() },
  };
  const at = (
    role: string,
    passengers = 0,
    { held = 'infantry', station = beach as TroopStation } = {},
  ): PlayerView =>
    ({
      ...view,
      me: {
        ...view.me,
        troops: [
          { id: 'rifle', role: held, stationedAt: origin },
          { id: 'transport', role, stationedAt: station },
          ...Array.from({ length: passengers }, (_, rank) => ({
            id: `passenger-${rank}`,
            role: 'infantry',
            stationedAt: station,
            carriedBy: 'transport',
          })),
        ],
      },
    }) as unknown as PlayerView;
  const aim = (seen: PlayerView, armed = column) =>
    compassOf(target, seen, armed, origin, 0, ['rifle']);
  const anchor = (seen: PlayerView, armed = column) =>
    aim(seen, armed)?.actions.find((action) => action.pictogram === 'anchor');

  it('marches to a cargo elsewhere and boards it on arrival, or rejoins its pile', () => {
    const compass = aim(at('cargo'));
    expect(compass?.actions.map((action) => action.label)).toEqual([
      'embarquer · Cargo',
      'rejoindre',
    ]);
    expect(compass?.actions[0]).toMatchObject({ key: 'aim', type: 'march', boardsOn: 'transport' });
  });

  /** **Une escadre posée sur un lac** : la rejoindre est viser le lac, et la rose le refuse du
   *  mot que le serveur rendrait (`LAKE_TARGET`), pas d'un « rejoindre » qu'il refuserait. */
  it('refuses to join a pile standing on a lake, by the lake', () => {
    const lake = {
      ...beach,
      lonLat: [50.5, 42],
      afloat: true,
      ground: 'lake',
      coastal: false,
    } as const;
    const onLake = { ...target, ground: 'lake', station: lake } as const;
    const seen = at('fighter', 0, { station: lake as TroopStation });
    const compass = compassOf(onLake, seen, column, origin, 0, ['rifle']);
    expect(compass?.actions.map((action) => action.label)).not.toContain('rejoindre');
    expect(compass?.refusal).toBe(fr.errors.LAKE_TARGET());
  });

  it('counts those aboard, not those who only stand there', () => {
    expect(anchor(at('cargo', 12))).toBeUndefined();
    expect(aim(at('cargo', 12), blitz)?.refusal).toContain('il en manque 1');
    expect(anchor(at('cargo', 11))).toBeDefined();
  });

  it('boards a transport of the pile one holds at once, without a march', () => {
    const own = { ...target, id: 'own-stack', station: origin };
    const compass = compassOf(own, at('cargo', 0, { station: origin }), column, origin, 0, [
      'rifle',
    ]);
    expect(compass?.actions[0]).toMatchObject({
      key: 'board',
      label: 'embarquer · Cargo',
      carrierId: 'transport',
    });
  });

  /** **En ronde, on ne monte à bord de rien** (#376) : la rose le dit du mot du serveur. */
  it('boards no troop on patrol, here or elsewhere, and says why', () => {
    const patrolling = (seen: PlayerView) =>
      ({
        ...seen,
        me: {
          ...seen.me,
          troops: seen.me.troops.map((troop) =>
            troop.id === 'rifle' ? { ...troop, patrol: { ends: ['a', 'b'], to: 'b' } } : troop,
          ),
        },
      }) as unknown as PlayerView;
    const own = { ...target, id: 'own-stack', station: origin };
    const here = compassOf(
      own,
      patrolling(at('cargo', 0, { station: origin })),
      column,
      origin,
      0,
      ['rifle'],
    );
    expect(here?.actions.map((action) => action.key)).not.toContain('board');
    const there = aim(patrolling(at('cargo')));
    expect(there?.actions).toEqual([]);
    expect(there?.refusal).toBe(fr.errors.ON_PATROL({ role: 'infantry' }));
  });

  it('seats infantry in a truck with a free seat, and never armour', () => {
    expect(anchor(at('landTransport', 1))).toBeDefined();
    expect(anchor(at('landTransport', 2))).toBeUndefined();
    expect(anchor(at('landTransport', 0, { held: 'armor' }))).toBeUndefined();
    expect(aim(at('landTransport', 0, { held: 'armor' }), blitz)?.refusal).toBe(
      'un camion ne porte que l’infanterie',
    );
  });

  it('seats only infantry in an air transport, and says so before the gesture', () => {
    expect(aim(at('airTransport', 0, { held: 'armor' }), blitz)?.refusal).toBe(
      fr.errors.AIR_TRANSPORT_SEATS_INFANTRY(),
    );
    expect(aim(at('airTransport', 0, { held: 'artillery' }), blitz)?.refusal).toBe(
      fr.errors.AIR_TRANSPORT_SEATS_INFANTRY(),
    );
    // Mondiale: the gun may still march to join the pile, but no wing is offered to board
    for (const held of ['artillery', 'landTransport', 'armor'])
      expect(anchor(at('airTransport', 0, { held }))).toBeUndefined();
  });

  it('boards nothing on an escort nor on a transport already moving', () => {
    expect(anchor(at('escort'))).toBeUndefined();
    const moving = {
      ...at('cargo'),
      arcs: [{ state: 'mine', troopIds: ['transport'] }],
    } as unknown as PlayerView;
    expect(anchor(moving)).toBeUndefined();
  });

  /** **En Blitz, pas de groupe d'unités de combat** (règle de Pierre, 15/10). */
  it('never groups two combat units in a Blitz', () => {
    const compass = aim(at('armor'), blitz);
    expect(compass?.actions).toEqual([]);
    expect(compass?.refusal).toBe(fr.compass.noSquad);
  });
});

describe('founding from the map', () => {
  const camp = {
    kind: 'force',
    ground: 'land',
    id: 'stack-point:12.0000,20.0000',
    country: 'LBY',
    name: '2 INF',
    headcount: 2,
    station: {
      kind: 'point',
      lonLat: [12, 20],
      country: 'LBY',
      afloat: false,
      ground: 'land',
      coastal: false,
    },
    regionId: 'LBY-001',
  } as const;

  const posted = (roles: ReadonlyArray<string>) =>
    ({
      ...view,
      me: {
        ...view.me,
        troops: roles.map((role, rank) => ({
          id: `T-${rank}`,
          role,
          stationedAt: {
            kind: 'point',
            lonLat: [12, 20],
            country: 'LBY',
            afloat: false,
            ground: 'land',
            coastal: false,
          },
        })),
      },
    }) as unknown as PlayerView;

  /** Le cargo n'a rien à faire là : la rose garde le motif. */
  it('founds nothing with a cargo, and says why', () => {
    const cargo = compassOf(camp, posted(['cargo']))!;
    expect(cargo.actions).toEqual([]);
    expect(cargo.refusal).toBe('un cargo ne fonde pas — seule l’infanterie plante un point');
  });

  it('founds nothing in a Blitz, so the sheet in hand has no founding to offer', () => {
    const blitz = { ...posted(['infantry']), mode: 'blitz' } as PlayerView;
    expect(compassOf(camp, blitz, null, null, 0, ['T-0'])?.actions ?? []).toEqual([]);
  });

  it('offers the founding on a posted column, carrying its point and its manifest', () => {
    const compass = compassOf(camp, posted(['infantry', 'infantry']));
    expect(compass?.actions.map((action) => action.key)).toEqual(['found']);
    expect(compass?.actions[0]).toMatchObject({
      pictogram: 'post',
      point: [12, 20],
      troopIds: ['T-0', 'T-1'],
    });
  });

  /**
   * La même fonction que le serveur refuse avec (`foundingRefusal`) : un char ne plante rien.
   * **Et le refus se lit** : la branche part, la rose reste, et le motif nomme le rôle fautif —
   * un menu qui se ferait muet laisserait le joueur chercher ce qu'il a manqué (ADR 0015).
   */
  it('withdraws it from a column no infantry stands in, and names the offending role', () => {
    const compass = compassOf(camp, posted(['armor']));
    expect(compass?.actions).toEqual([]);
    expect(compass?.refusal).toBe('un blindé ne fonde pas — seule l’infanterie plante un point');
  });

  /** Un avant-poste porte un chantier hors de chez soi (ADR 0004) : sur son propre sol, il
   *  n'apporte rien, et le serveur répond `FRIENDLY_TARGET`. Le motif nomme la région, parce que
   *  « on ne marche pas sur les siens » répondrait à côté d'un geste qui n'est pas une marche. */
  it('withdraws it on ground already carrying one of my buildings, and names the region', () => {
    const home = posted(['infantry']);
    const compass = compassOf({ ...camp, regionId: 'FRA-9999' }, {
      ...home,
      me: { ...home.me, buildings: [{ regionId: 'FRA-9999' }] },
    } as unknown as PlayerView);
    expect(compass?.actions).toEqual([]);
    expect(compass?.refusal).toBe('Nord porte déjà un de vos bâtiments');
  });

  /**
   * **Désigner une troupe l'arme** (correctif du 30/08), et la rose lui rend malgré tout son
   * éventail ordinaire : la pile qu'on tient n'est pas une destination, et lui retirer « fonder »
   * parce qu'elle est en visée reviendrait à rendre le geste inaccessible dès qu'on la sélectionne.
   */
  it('keeps the founding on the pile itself while a column is armed', () => {
    const armed = {
      roles: ['infantry' as const],
      myRegionIds: new Set<string>(),
      myOutpostIds: new Set<string>(),
      departureBuildings: new Set<BuildingKey>(),
      afloat: false,
      coastal: false,
    };
    const compass = compassOf(camp, posted(['infantry']), armed);
    expect(compass?.actions.map((action) => action.key)).toEqual(['found']);
  });

  /** **Fonder porte sur la composition tenue**, pas sur toute la pile : décocher le blindé
   *  rend la branche, et le manifeste n'emporte que l'infanterie. */
  it('founds with the composition in hand, not the whole pile', () => {
    const armed = {
      roles: ['infantry' as const],
      myRegionIds: new Set<string>(),
      myOutpostIds: new Set<string>(),
      departureBuildings: new Set<BuildingKey>(),
      afloat: false,
      coastal: false,
    };
    const pile = posted(['infantry', 'armor']);
    const inHand = (ids: ReadonlyArray<string>) =>
      compassOf(camp, pile, armed, camp.station, 0, ids);
    expect(inHand(['T-0'])?.actions[0]).toMatchObject({ key: 'found', troopIds: ['T-0'] });
    const whole = inHand(['T-0', 'T-1']);
    expect(whole?.actions).toEqual([]);
    expect(whole?.refusal).toBe('un blindé ne fonde pas — seule l’infanterie plante un point');
  });

  /**
   * **Un observateur regarde, il ne vise plus** (31/08). Le serveur refuse déjà tout
   * (`requirePlayable`) : une rose qui garderait « fonder » ou « bâtir » promettrait au défait
   * l'ordre qu'il ne peut plus obtenir — et rien n'est grisé, jamais (ADR 0015).
   */
  it('leaves an observer nothing at all — not even a fan to open', () => {
    const armed = {
      roles: ['infantry' as const],
      myRegionIds: new Set<string>(),
      myOutpostIds: new Set<string>(),
      departureBuildings: new Set<BuildingKey>(),
      afloat: false,
      coastal: false,
    };
    const standing = posted(['infantry']);
    const observing = {
      ...standing,
      me: { ...standing.me, defeated: true },
    } as unknown as PlayerView;
    expect(compassOf(camp, observing, armed)).toBeNull();
    expect(
      compassOf({ kind: 'region', id: 'FRA-5333', name: 'Paris', country: 'FRA' }, observing),
    ).toBeNull();
  });

  /** Une pile en route n'est plus posée : son manifeste est vide, il n'y a rien à planter — et
   *  c'est ce que le motif dit, plutôt que de refermer la rose sur un silence. */
  it('withdraws it while the column is walking, and says the address is empty', () => {
    const walking = posted(['infantry']);
    const compass = compassOf(camp, {
      ...walking,
      arcs: [{ state: 'mine', troopIds: ['T-0'] }],
    } as unknown as PlayerView);
    expect(compass?.actions).toEqual([]);
    expect(compass?.refusal).toBe('un mouvement part avec au moins une troupe');
  });
});

/**
 * **L'élévation rendue à la carte** (décisions 54a, 56a, 57a) : le clic droit sur un mât ouvre la
 * même rose, avec une branche de plus. Les états sont ceux d'`upgradeHold` et d'aucune autre
 * table — un seul dit à la fois, dans l'ordre du contrat 04 : file, plafond, matière.
 */
describe('raising a level from the map', () => {
  const mine = {
    id: 'B-01',
    key: 'mine' as BuildingKey,
    name: 'Mine',
    regionId: 'FRA-9999',
    point: [3, 50] as const,
    level: 1,
    nextLevelCost: { steel: 54 } as Cost,
    nextLevelMinutes: 54,
    cappedByHq: false,
  };

  const standing = (building: Partial<typeof mine>, me: Record<string, unknown> = {}): PlayerView =>
    ({
      ...view,
      me: { ...view.me, buildings: [{ ...mine, ...building }], ...me },
    }) as unknown as PlayerView;

  const mast = {
    kind: 'building',
    id: 'B-01',
    key: 'mine',
    level: 1,
    regionId: 'FRA-9999',
  } as const;

  it('withholds « raser » while a capture runs on it, and says why (#450)', () => {
    const besieged = {
      ...standing({}),
      captures: [{ side: 'defender', target: { kind: 'building', id: 'B-01' }, stoppedAt: null }],
    } as unknown as PlayerView;
    const compass = compassOf(mast, besieged);
    expect(compass?.actions.map((action) => action.key)).toEqual(['upgrade']);
    expect(compass?.refusal).toBe(fr.errors.DEMOLITION_UNDER_CAPTURE());
  });

  it('says the capture beside a refused raise, both at once (#450)', () => {
    const besieged = {
      ...standing({ cappedByHq: true }),
      captures: [{ side: 'defender', target: { kind: 'building', id: 'B-01' }, stoppedAt: null }],
    } as unknown as PlayerView;
    expect(compassOf(mast, besieged)?.refusal).toContain(fr.errors.DEMOLITION_UNDER_CAPTURE());
  });

  it('offers the raise, its flat figure and its bill against the stock', () => {
    const compass = compassOf(mast, standing({}));
    expect(compass?.kicker).toBe('bâtiment · niveau 1');
    expect(compass?.name).toBe('Mine');
    expect(compass?.actions.map((action) => action.key)).toEqual(['upgrade', 'demolish']);
    expect(compass?.actions[0]).toMatchObject({
      pictogram: 'chevron',
      label: 'améliorer',
      buildingKey: 'mine',
      regionId: 'FRA-9999',
      figure: { steel: 54 },
      bill: [{ text: 'acier 54 / 1000', lacking: false }],
      duration: '00:54:00',
      consequence: 'passer Mine au niveau 2',
      hold: null,
    });
    expect(compass?.refusal).toBeNull();
  });

  it('offers nothing on a mast in a Blitz, where nothing is built or raised', () => {
    expect(compassOf(mast, { ...standing({}), mode: 'blitz' })).toBeNull();
  });

  /**
   * File et plafond : **la branche disparaît** et la rose parle par son motif — règle générale de
   * l'ADR 0015, rien de grisé. La phrase est celle du serveur, jamais une paraphrase.
   */
  it('withdraws the branch when a work already stands in that region, and says so', () => {
    const compass = compassOf(
      mast,
      standing(
        {},
        {
          construction: {
            regionId: 'FRA-9999',
            key: 'mine',
            outpostId: null,
            point: [3, 50],
            minutesLeft: 10,
          },
        },
      ),
    );
    /** Raser ne dépend d'aucune file : ce qu'on efface n'attend pas son tour. */
    expect(compass?.actions.map((action) => action.key)).toEqual(['demolish']);
    expect(compass?.refusal).toBe(
      'un chantier vise déjà ce bâtiment — annulez-le ou attendez son tour',
    );
  });

  it('withdraws it under the headquarters ceiling, with the ceiling’s own sentence', () => {
    const compass = compassOf(mast, standing({ cappedByHq: true }));
    expect(compass?.actions.map((action) => action.key)).toEqual(['demolish']);
    expect(compass?.refusal).toBe('plafonné par le QG — montez le quartier général d’abord');
  });

  /**
   * **Raser, et le seul mât qui ne le porte pas** (demande du 15/09). La branche vient en
   * dernier — ce qu'on efface n'est jamais ce qu'on cherche en ouvrant un menu — et le quartier
   * général n'en a pas : rien de grisé, la rose du QG garde ce qu'elle a.
   */
  it('offers « raser » last, and never on the headquarters', () => {
    const razed = compassOf(mast, standing({}))?.actions.at(-1);
    expect(razed).toMatchObject({ key: 'demolish', pictogram: 'rubble', buildingId: 'B-01' });

    const hq = compassOf({ ...mast, key: 'hq' }, standing({ key: 'hq', name: 'Quartier général' }));
    expect(hq?.actions.some((action) => action.key === 'demolish')).toBe(false);
  });

  /**
   * **La seule branche grisée du jeu** (exception assumée 54a) : une matière qui manque est
   * transitoire et se date, quand un ordre illégal ne se rattrape jamais. Elle reste donc, avec
   * sa raison et son échéance — et le motif de la rose ne parle pas par-dessus elle.
   */
  it('greys the branch for a missing matter, with the reason and the date', () => {
    const short = standing(
      { nextLevelCost: { steel: 108, coal: 72 } },
      {
        resources: {
          ...(view.me.resources as Record<string, unknown>),
          coal: { stock: 20, ratePerHour: 10, cap: 1000 },
        },
      },
    );
    const compass = compassOf(mast, short);
    expect(compass?.refusal).toBeNull();
    /** L'ordre est celui de `RESOURCES`, comme la ligne d'élévation des fenêtres facture déjà
     *  (`CostLine`) : le même prix lu à deux endroits ne doit pas s'écrire dans deux ordres. */
    expect(compass?.actions[0]).toMatchObject({
      figure: { steel: 108, coal: 72 },
      bill: [
        { text: 'acier 108 / 1000', lacking: false },
        { text: 'charbon 72 / 20', lacking: true },
      ],
      hold: {
        reason: 'il faut 72 de charbon (20 disponibles)',
        availability: 'disponible dans 05:12:00',
      },
    });
  });

  /** Rien ne produit la matière : un compte à rebours mentirait, la phrase nomme ce qu'il faut
   *  bâtir — la même que la ligne d'élévation des fenêtres. */
  it('names the building to raise when nothing produces the matter at all', () => {
    const never = standing(
      { nextLevelCost: { steel: 108 } },
      {
        resources: {
          ...(view.me.resources as Record<string, unknown>),
          steel: { stock: 0, ratePerHour: 0, cap: 1000 },
        },
      },
    );
    expect(compassOf(mast, never)?.actions[0]).toMatchObject({
      hold: { availability: 'jamais : aucune mine' },
    });
  });

  /** Le plafond n'est pas l'absence d'un producteur : la rose dit l'entrepôt, pas la mine. */
  it('names the ceiling and the warehouse when a producer exists but the bill is above the cap', () => {
    const over = standing(
      { nextLevelCost: { steel: 1500 } },
      {
        resources: {
          ...(view.me.resources as Record<string, unknown>),
          steel: { stock: 0, ratePerHour: 10, cap: 1000 },
        },
      },
    );
    const availability = (compassOf(mast, over)?.actions[0] as { hold: { availability: string } })
      .hold.availability;
    expect(availability).toContain('1');
    expect(availability).toContain('entrepôt');
    expect(availability).not.toContain('jamais');
  });

  /**
   * **Un mât à soi est une destination en visée** (décisions 64b, 69a, 70b) : la colonne vient
   * y entrer, la branche le dit, et la seule marche offerte est celle-là — ni « améliorer », qui
   * appartient à la rose au repos.
   */
  it('offers « entrer en garnison » to an armed infantry, and nothing else', () => {
    const armed = {
      roles: ['infantry' as const],
      myRegionIds: new Set(['FRA-9999']),
      myOutpostIds: new Set<string>(),
      departureBuildings: new Set<BuildingKey>(['barracks']),
      afloat: false,
      coastal: false,
    };
    const compass = compassOf(mast, standing({}), armed);
    expect(compass?.kicker).toBe('visée armée · 1 troupe');
    expect(compass?.name).toBe('Mine');
    expect(compass?.actions).toHaveLength(1);
    expect(compass?.actions[0]).toMatchObject({
      key: 'aim',
      type: 'march',
      label: 'entrer en garnison',
      pictogram: 'doorway',
      aim: { kind: 'building', buildingId: 'B-01', key: 'mine' },
    });
    expect(compass?.refusal).toBeNull();
  });

  /** The same mast under another key: the fixture's building is a mine, and these cases need
   *  a barracks and a port standing in its place. */
  const housing = (key: BuildingKey, name: string): PlayerView =>
    ({ ...view, me: { ...view.me, buildings: [{ ...mine, key, name }] } }) as unknown as PlayerView;

  /** La table 70b, dans les mots du serveur : le motif nomme le rôle et le bâtiment, et la rose
   *  s'ouvre dessus plutôt que de griser une branche (ADR 0015). */
  it('opens on the motive for a role the building is shut to', () => {
    const armour = {
      roles: ['armor' as const],
      myRegionIds: new Set(['FRA-9999']),
      myOutpostIds: new Set<string>(),
      departureBuildings: new Set<BuildingKey>(['barracks']),
      afloat: false,
      coastal: false,
    };
    const onMine = compassOf(mast, standing({}), armour);
    expect(onMine?.actions).toEqual([]);
    expect(onMine?.refusal).toBe('un blindé n’entre pas dans une mine');

    const onBarracks = compassOf(
      { ...mast, key: 'barracks' },
      housing('barracks', 'Caserne'),
      armour,
    );
    expect(onBarracks?.actions.map((action) => action.label)).toEqual(['entrer en garnison']);
  });

  it('sends a cargo to a port and keeps it out of a barracks', () => {
    const fleet = {
      roles: ['cargo' as const],
      myRegionIds: new Set(['FRA-9999']),
      myOutpostIds: new Set<string>(),
      departureBuildings: new Set<BuildingKey>(['port']),
      afloat: false,
      coastal: false,
    };
    const onBarracks = compassOf(
      { ...mast, key: 'barracks' },
      housing('barracks', 'Caserne'),
      fleet,
    );
    expect(onBarracks?.refusal).toBe('un cargo n’entre pas dans une caserne');
    const onPort = compassOf({ ...mast, key: 'port' }, housing('port', 'Port'), fleet);
    expect(onPort?.actions.map((action) => action.label)).toEqual(['entrer en garnison']);
  });

  /** Seuls les siens sont dessinés ; un mât que la vue ne porte plus n'ouvre rien en visée. */
  it('opens nothing on a mast the view no longer carries', () => {
    const armed = {
      roles: ['infantry' as const],
      myRegionIds: new Set<string>(),
      myOutpostIds: new Set<string>(),
      departureBuildings: new Set<BuildingKey>(),
      afloat: false,
      coastal: false,
    };
    expect(compassOf({ ...mast, id: 'B-gone' }, standing({}), armed)).toBeNull();
  });

  /** Le clic droit reste inerte pour un défait, sur un bâtiment comme partout ailleurs. */
  it('opens nothing for an observer', () => {
    const observing = standing({}, { defeated: true });
    expect(compassOf(mast, observing)).toBeNull();
  });
});

/**
 * **Bombarder** (B20, lot 6b) : sur une unité en vue, la pièce en main tire de sa batterie, et
 * la rose dit pourquoi elle ne le peut pas — la même fonction que `movements.bombard`.
 */
describe('the bombardment on the rose', () => {
  const battery = {
    kind: 'point',
    lonLat: [2.35, 48.85],
    country: 'FRA',
    afloat: false,
    ground: 'land',
    coastal: false,
  };
  const gunner = (extra: Record<string, unknown> = {}) =>
    ({
      ...view,
      mode: 'blitz',
      theatre: 'europe',
      camps: [
        { id: 'camp-r', lastKnown: false },
        { id: 'camp-old', lastKnown: true },
      ],
      me: {
        ...view.me,
        troops: [{ id: 'G-1', role: 'artillery', tier: 1, stationedAt: battery, ...extra }],
      },
    }) as unknown as PlayerView;
  const rule = {
    roles: ['artillery'],
    myRegionIds: new Set<string>(),
    myOutpostIds: new Set<string>(),
    departureBuildings: new Set(),
    afloat: false,
    coastal: false,
    blitz: {
      theatre: { id: 'europe', box: { west: -12, south: 34, east: 45, north: 72 } },
      reloading: false,
      occupiedBuildingIds: new Set<string>(),
    },
  } as unknown as Parameters<typeof compassOf>[2];
  const camp = (point: readonly [number, number], id = 'camp-r'): CompassTarget => ({
    kind: 'camp',
    id,
    point,
    country: 'FRA',
    name: 'camp relevé',
  });
  const ROUEN = [1.1, 49.44] as const;
  const NOW = 1_000_000;
  const fire = (target: CompassTarget, extra?: Record<string, unknown>) =>
    compassOf(target, gunner(extra), rule, battery as never, 0, ['G-1'], NOW);

  it('offers « bombarder » alone on a seen unit within range', () => {
    const compass = fire(camp(ROUEN))!;
    expect(compass.actions.map((action) => action.key)).toEqual(['bombard']);
    expect(compass.actions[0]).toMatchObject({
      troopId: 'G-1',
      target: { kind: 'camp', campId: 'camp-r' },
    });
  });

  it('names why it holds its fire', () => {
    expect(fire(camp([2.13, 48.8]))?.refusal).toMatch(/^trop près : 17 km/);
    expect(fire(camp([4.85, 45.75]))?.refusal).toMatch(/^hors de portée/);
    expect(fire(camp(ROUEN), { emplacedAt: NOW + 12_000 })?.refusal).toMatch(/prête dans 12 s/);
    expect(fire(camp(ROUEN), { reloadUntil: NOW + 5_000 })?.refusal).toBe(fr.errors.RELOADING());
    expect(fire(camp(ROUEN, 'camp-old'))?.refusal).toBe(fr.errors.NOTHING_TO_ATTACK());
    expect(fire(camp(ROUEN))?.actions.every((action) => action.key === 'bombard')).toBe(true);
  });

  it('holds its fire aboard a transport', () => {
    const afloat = { ...battery, afloat: true };
    const aboard = {
      ...gunner(),
      me: {
        ...gunner().me,
        troops: [{ id: 'G-1', role: 'artillery', tier: 1, stationedAt: afloat }],
      },
    } as unknown as PlayerView;
    expect(compassOf(camp(ROUEN), aboard, rule, afloat as never, 0, ['G-1'], NOW)?.refusal).toBe(
      fr.errors.ABOARD(),
    );
  });
  /** **En Mondiale** (4.10) : des kilomètres, des salves en crans, et l'escouade mêlée attaque. */
  it('fires in a Mondiale, out of rounds says so, and a mixed squad attacks instead', () => {
    const mondiale = { ...gunner(), mode: 'mondiale', theatre: null } as unknown as PlayerView;
    const open = { ...rule, blitz: undefined };
    const at = (column: object) =>
      compassOf(camp(ROUEN), mondiale, column as never, battery as never, 0, ['G-1'], NOW);
    expect(at(open)?.actions.map((action) => action.key)).toEqual(['bombard']);
    expect(at({ ...open, outOfRounds: true })?.refusal).toBe(fr.errors.NO_ROUNDS());
    expect(at({ ...open, roles: ['artillery', 'infantry'] })?.actions ?? []).not.toContainEqual(
      expect.objectContaining({ key: 'bombard' }),
    );
  });
});
