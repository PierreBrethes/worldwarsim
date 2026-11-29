import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLASSIC_MAPPING, WHEEL_ACTS_MAPPING } from '@/domain/mouse-mapping';
import { DEFAULT_TOGGLES } from '@/domain/indicators';
import {
  forgetHudScale,
  keepHudScale,
  readHudScale,
  keepIndicatorToggles,
  keepMouseMapping,
  keepPatchnotesRead,
  readPatchnotesRead,
  readIndicatorToggles,
  readMouseMapping,
  keepSound,
  readSound,
  keepTilesStep,
  readTilesStep,
} from './settings';

/** Le magasin du navigateur, réduit à ce que les réglages lui demandent. */
const kept = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  },
});

beforeEach(() => kept.clear());

describe('le zoom de l’interface', () => {
  const windowOf = (width: number, coarse = false) => {
    vi.stubGlobal('window', { innerWidth: width });
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('coarse') ? coarse : width <= 767,
    }));
  };

  it('suit la largeur de la fenêtre tant que rien n’est choisi', () => {
    windowOf(1366);
    expect(readHudScale()).toBe(100);
    windowOf(1440);
    expect(readHudScale()).toBe(110);
    windowOf(1920);
    expect(readHudScale()).toBe(120);
  });

  it('garde le choix du joueur sur toutes les largeurs, puis l’oublie', () => {
    windowOf(1366);
    keepHudScale(140);
    expect(readHudScale()).toBe(140);
    windowOf(1920);
    expect(readHudScale()).toBe(140);
    forgetHudScale();
    expect(readHudScale()).toBe(120);
  });

  /**
   * Avant #749 le zoom n'avait qu'un défaut, 120 %, que « défaut » et les boutons écrivaient comme
   * n'importe quelle valeur : ce 120 % là n'est pas un choix, et la correction doit atteindre
   * celui qui a touché le réglage une fois.
   */
  it('lit un 120 % gardé avant #749 comme une absence de choix', () => {
    kept.set('wws-hud-scale', '120');
    windowOf(1366);
    expect(readHudScale()).toBe(100);
    windowOf(1440);
    expect(readHudScale()).toBe(110);
  });

  it('garde un autre zoom réglé avant #749, que « défaut » oublie', () => {
    kept.set('wws-hud-scale', '140');
    windowOf(1366);
    expect(readHudScale()).toBe(140);
    forgetHudScale();
    expect(readHudScale()).toBe(100);
  });

  it('tient un 120 % choisi depuis, même là où la fenêtre en tient moins', () => {
    kept.set('wws-hud-scale', '120');
    windowOf(1366);
    keepHudScale(120);
    expect(readHudScale()).toBe(120);
  });

  it('borne un choix hors de la plage et laisse le doigt à 120 %', () => {
    windowOf(1366);
    keepHudScale(900);
    expect(readHudScale()).toBe(200);
    forgetHudScale();
    windowOf(1024, true);
    expect(readHudScale()).toBe(120);
  });
});

describe('le mappage gardé par le navigateur', () => {
  it('retombe sur le défaut sans rien de gardé', () => {
    expect(readMouseMapping()).toEqual(CLASSIC_MAPPING);
  });

  it('rend ce qu’on lui a confié', () => {
    keepMouseMapping(WHEEL_ACTS_MAPPING);
    expect(readMouseMapping()).toEqual(WHEEL_ACTS_MAPPING);
  });

  /** Une valeur abîmée ne se rattrape pas : un mappage à moitié valide serait un plateau sur
   *  lequel un rôle manque, et personne pour dire lequel. */
  it('retombe sur le défaut sur une valeur abîmée', () => {
    for (const corrupt of ['{', 'null', '"classique"', '{"left":"act","middle":"act"}']) {
      kept.set('wws-mouse-mapping', corrupt);
      expect(readMouseMapping()).toEqual(CLASSIC_MAPPING);
    }
  });
});

describe('les bascules gardées par le navigateur', () => {
  /** Éteinte, elle voulait dire « au rapproché seulement » : plus maintenant. */
  it('relit un ancien « éteint » comme le défaut, cochée', () => {
    kept.set('wws-edge-indicators', JSON.stringify({ ...DEFAULT_TOGGLES, deposits: false }));
    expect(readIndicatorToggles().deposits).toBe(true);
  });

  it('garde les gisements masqués quand le joueur les masque', () => {
    keepIndicatorToggles({ ...DEFAULT_TOGGLES, deposits: false });
    expect(readIndicatorToggles().deposits).toBe(false);
  });

  it('allume « noms des villes » sous un réglage d’avant la couche, et garde son extinction', () => {
    kept.set('wws-edge-indicators', JSON.stringify({ buildings: false, depositsEverywhere: true }));
    const old = readIndicatorToggles();
    expect(old['city-names']).toBe(true);
    expect(old.buildings).toBe(false);
    keepIndicatorToggles({ ...DEFAULT_TOGGLES, 'city-names': false });
    expect(readIndicatorToggles()['city-names']).toBe(false);
  });

  it('allume « tracé des tournées » sous un réglage d’avant la couche, et garde son extinction', () => {
    kept.set('wws-edge-indicators', JSON.stringify({ buildings: false, 'city-names': false }));
    const old = readIndicatorToggles();
    expect(old['tour-ink']).toBe(true);
    expect(old['city-names']).toBe(false);
    keepIndicatorToggles({ ...DEFAULT_TOGGLES, 'tour-ink': false });
    expect(readIndicatorToggles()['tour-ink']).toBe(false);
  });

  it('allume « course » sous un réglage d’avant la couche, et garde son extinction', () => {
    kept.set('wws-edge-indicators', JSON.stringify({ buildings: false }));
    expect(readIndicatorToggles().race).toBe(true);
    kept.set('wws-edge-indicators', JSON.stringify({ buildings: false, race: false }));
    expect(readIndicatorToggles().race).toBe(false);
  });

  it('éteint « hors champ » sous un réglage d’avant la fusion des calques', () => {
    kept.set('wws-edge-indicators', JSON.stringify({ outposts: true, forces: true, intel: true }));
    expect(readIndicatorToggles().offscreen).toBe(false);
  });
});

describe('les bulletins lus par le navigateur', () => {
  it('part de rien, et rend ce qu’on a lu', () => {
    expect(readPatchnotesRead().size).toBe(0);
    keepPatchnotesRead(new Set(['2026-11-01']));
    expect(readPatchnotesRead()).toEqual(new Set(['2026-11-01']));
  });

  it('ignore un magasin abîmé', () => {
    kept.set('wws-patchnotes-read', '{oops');
    expect(readPatchnotesRead().size).toBe(0);
  });
});

describe('le son, un seul réglage', () => {
  it('sonne plein par défaut', () => {
    expect(readSound()).toBe('full');
  });

  it('reprend les deux anciennes bascules : coupé seulement si les deux l’étaient', () => {
    kept.set('wws-telegraph-sound', 'muted');
    expect(readSound()).toBe('full');
    kept.set('wws-table-sound', 'muted');
    expect(readSound()).toBe('off');
  });

  it('rend ce qu’on lui a confié, devant les anciennes clés', () => {
    kept.set('wws-telegraph-sound', 'muted');
    kept.set('wws-table-sound', 'muted');
    keepSound('reduced');
    expect(readSound()).toBe('reduced');
  });
});

describe('le cran de l’étage des tuiles', () => {
  it('arrive replié, retient le rang choisi, et ne lève pas sur un magasin fermé', () => {
    expect(readTilesStep()).toBe('collapsed');
    keepTilesStep('peek');
    expect(readTilesStep()).toBe('peek');
    const shut = () => {
      throw new Error('SecurityError');
    };
    const get = vi.spyOn(localStorage, 'getItem').mockImplementation(shut);
    const set = vi.spyOn(localStorage, 'setItem').mockImplementation(shut);
    expect(readTilesStep()).toBe('collapsed');
    expect(() => keepTilesStep('peek')).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});
