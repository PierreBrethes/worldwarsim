import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PARACHUTE_MS } from './parachute';
import { BEAM_FADE_MS } from './strategic-masts';
import { barracksDoors } from './timelines/barracks';
import { RAZE_MS } from './timelines/raze';
import { FLAG_SWAP_MS } from '@/domain/ink-bursts';
import { SWEEP_MS } from '@/domain/deposit-sweep';
import { REPLAY_MS } from '@/domain/replay';
import {
  FLOW_FULL_MS,
  FLOW_REDUCED_MS,
  FLOW_TOUCH_MS,
  flowPaceOf,
  FrameDemand,
  HEARTBEAT_MS,
  SETTLE_MS,
} from './frame-demand';

describe('FrameDemand', () => {
  it('renders through the whole settle window after a stir, then rests', () => {
    const demand = new FrameDemand(0);
    expect(demand.due(0)).toBe('stirred');
    expect(demand.due(SETTLE_MS)).toBe('stirred');
    expect(demand.due(SETTLE_MS + 16)).toBeNull();

    demand.stir(SETTLE_MS + 32);
    expect(demand.due(SETTLE_MS + 32)).toBe('stirred');
    expect(demand.due(2 * SETTLE_MS + 32)).toBe('stirred');
    expect(demand.due(2 * SETTLE_MS + 48)).toBeNull();
  });

  it('renders one ambient frame for a single request without opening the window', () => {
    const demand = new FrameDemand(0);
    expect(demand.due(SETTLE_MS + 100)).toBe('heartbeat');
    expect(demand.due(SETTLE_MS + 116)).toBeNull();
    demand.request();
    expect(demand.due(SETTLE_MS + 132)).toBe('ambient');
    expect(demand.due(SETTLE_MS + 148)).toBeNull();
  });

  it('never stays frozen: a heartbeat frame is due even when nothing stirred', () => {
    const demand = new FrameDemand(0);
    const lastStirred = SETTLE_MS;
    expect(demand.due(lastStirred)).toBe('stirred');

    let rendered = 0;
    for (let now = lastStirred + 16; now <= lastStirred + 10 * HEARTBEAT_MS; now += 16) {
      if (demand.due(now) === 'heartbeat') rendered += 1;
    }
    expect(rendered).toBeGreaterThanOrEqual(9);
    expect(rendered).toBeLessThanOrEqual(10);
  });

  it('keeps the heartbeat whole under an ambience that asks at thirty frames a second', () => {
    const demand = new FrameDemand(0);
    const lastStirred = SETTLE_MS;
    demand.due(lastStirred);

    const reasons: string[] = [];
    for (let now = lastStirred + 33; now <= lastStirred + 10 * HEARTBEAT_MS; now += 33) {
      demand.request();
      reasons.push(demand.due(now) ?? 'none');
    }
    expect(reasons).not.toContain('none');
    const whole = reasons.filter((reason) => reason === 'heartbeat').length;
    expect(whole).toBeGreaterThanOrEqual(9);
    expect(whole).toBeLessThanOrEqual(10);
  });

  it('holds the ambience at the finger to the pace of a flowing thread', () => {
    const ambientFrames = (floor: number): number => {
      const demand = new FrameDemand(0, floor);
      demand.due(SETTLE_MS);
      let count = 0;
      for (let now = SETTLE_MS + 16; now <= SETTLE_MS + 10_000; now += 16) {
        demand.request();
        if (demand.due(now) === 'ambient') count += 1;
      }
      return count;
    };
    expect(ambientFrames(FLOW_TOUCH_MS)).toBeLessThanOrEqual(10 * 15);
    expect(ambientFrames(FLOW_TOUCH_MS)).toBeGreaterThanOrEqual(10 * 10);
    expect(ambientFrames(0)).toBeGreaterThan(10 * 50);
  });

  it('tells the frames a flowing thread asks from the heartbeat, which still beats once a second', () => {
    const demand = new FrameDemand(0);
    demand.due(SETTLE_MS);
    const reasons: string[] = [];
    for (let now = SETTLE_MS + 16; now <= SETTLE_MS + 10_000; now += 16) {
      const reason = demand.due(now, FLOW_FULL_MS);
      if (reason !== null) reasons.push(reason);
    }
    const beats = reasons.filter((reason) => reason === 'heartbeat').length;
    expect(beats).toBeGreaterThanOrEqual(9);
    expect(beats).toBeLessThanOrEqual(10);
    expect(reasons.filter((reason) => reason === 'flow').length).toBeGreaterThanOrEqual(10 * 26);
  });

  it('answers a whole frame asked for, and a sheet lifted, as a heartbeat under a flowing thread', () => {
    const demand = new FrameDemand(0);
    demand.due(SETTLE_MS);
    expect(demand.due(SETTLE_MS + 40, FLOW_FULL_MS)).toBe('flow');
    demand.whole();
    expect(demand.due(SETTLE_MS + 56, FLOW_FULL_MS)).toBe('heartbeat');
    expect(demand.due(SETTLE_MS + 96, FLOW_FULL_MS)).toBe('flow');
    demand.cover(true);
    demand.cover(false);
    expect(demand.due(SETTLE_MS + 112, FLOW_FULL_MS)).toBe('heartbeat');
  });

  it('paces a flowing thread: ten whole frames a second reduced, thirty active, none when hidden', () => {
    const wholeFrames = (pace: number): number => {
      const demand = new FrameDemand(0);
      demand.due(SETTLE_MS);
      let count = 0;
      for (let now = SETTLE_MS + 16; now <= SETTLE_MS + 10_000; now += 16)
        if (demand.due(now, pace) !== null) count += 1;
      return count;
    };
    expect(wholeFrames(FLOW_REDUCED_MS)).toBeLessThanOrEqual(10 * 10);
    expect(wholeFrames(FLOW_REDUCED_MS)).toBeGreaterThanOrEqual(10 * 8);
    expect(wholeFrames(FLOW_FULL_MS)).toBeLessThanOrEqual(10 * 32);
    expect(wholeFrames(FLOW_FULL_MS)).toBeGreaterThanOrEqual(10 * 28);
    expect(wholeFrames(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('paces a thread at fifteen frames a second under a finger, thirty at the desk, ten reduced (#189)', () => {
    expect(flowPaceOf('full', false)).toBe(FLOW_FULL_MS);
    expect(flowPaceOf('full', true)).toBe(FLOW_TOUCH_MS);
    expect(1000 / FLOW_TOUCH_MS).toBeCloseTo(15, 0);
    expect(flowPaceOf('reduced', true)).toBe(FLOW_REDUCED_MS);
    expect(flowPaceOf('reduced', false)).toBe(FLOW_REDUCED_MS);
  });

  it('folds the ambience into a flowing thread: no more frames than the flow asks (#189)', () => {
    const demand = new FrameDemand(0);
    demand.due(SETTLE_MS);
    let frames = 0;
    for (let now = SETTLE_MS + 16; now <= SETTLE_MS + 10_000; now += 16) {
      demand.request();
      if (demand.due(now, FLOW_FULL_MS) !== null) frames += 1;
    }
    expect(frames).toBeLessThanOrEqual(10 * 32);
  });

  it('draws nothing under a covering sheet, and one whole frame when it lifts (#189)', () => {
    const demand = new FrameDemand(0);
    demand.cover(true);
    demand.stir(100);
    demand.request();
    expect(demand.due(116)).toBeNull();
    const lifted = SETTLE_MS + HEARTBEAT_MS + 300;
    expect(demand.due(lifted - 100, FLOW_FULL_MS)).toBeNull();
    demand.stir(lifted);
    demand.cover(false);
    expect(demand.due(lifted + 16)).toBe('heartbeat');
    expect(demand.due(lifted + 32)).toBeNull();
  });

  it('keeps the settle window of a stir asked with the lifting, before the engine’s own (#189)', () => {
    const demand = new FrameDemand(0);
    demand.cover(true);
    const lifted = SETTLE_MS + HEARTBEAT_MS + 300;
    expect(demand.due(lifted - 100)).toBeNull();
    demand.stir(lifted); // an ink burst, sent in the commit that closes the sheet
    demand.stir(lifted); // `cover()` asks its own frame first
    demand.cover(false);
    expect(demand.due(lifted + 16)).toBe('stirred');
    expect(demand.due(lifted + SETTLE_MS - 16)).toBe('stirred');
  });

  it('draws one whole frame on demand, without opening the window (#272, reduced motion)', () => {
    const demand = new FrameDemand(0);
    demand.due(SETTLE_MS);
    expect(demand.due(SETTLE_MS + 16)).toBeNull();
    demand.whole();
    expect(demand.due(SETTLE_MS + 32)).toBe('heartbeat');
    expect(demand.due(SETTLE_MS + 48)).toBeNull();
  });

  it('renders a stirred frame whole even when the ambience asked for it too', () => {
    const demand = new FrameDemand(0);
    demand.request();
    expect(demand.due(16)).toBe('stirred');
  });
});

/**
 * **La moitié statique de la règle**, comme `roleOf` et le balayage des tables côté serveur :
 * la carte ne rend plus que sur demande, donc une méthode publique du moteur qui change ce
 * qu'on voit sans appeler `invalidate()` laisserait l'écran en retard — et rien d'autre ne le
 * dirait. Une méthode qui **ne fait que lire** se déclare ici, nommément.
 */
describe('every public method of the engine asks for a frame', () => {
  const READ_ONLY: ReadonlySet<string> = new Set([
    'invalidate',
    /** Only a listener: the cue that fills the tag asked for its frames. */
    'watchBoarded',
    'pieceRect',
    'heapPoint',
    'ownsPile',
    'screenOf',
    'screenOfAnchor',
    'boardPointOfAnchor',
    'nameSpots',
    'subscribeRest',
    'markRects',
    'heldRects',
    /** The decor's names are a canvas of their own, painted at the rest that reserved them. */
    'reserveNames',
    'cameraDistance',
    'cameraPose',
    /** A count of the frames already drawn, read by `?mesure`. */
    'frameReading',
    'settlesIn',
    'sweepOrigin',
    'atZoomFloor',
    'countryAtPoint',
    'pointAt',
    'regionAtPoint',
    'disbandGround',
    'watchDisbandGround',
    'maquetteAtPoint',
    'regionAtLonLat',
    'coastAt',
    'coastPendingAt',
    'walkableAt',
    'landAt',
    'groundAt',
    'liaisonAt',
    'consumeCarry',
    'dispose',
  ]);

  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, 'index.ts'), 'utf-8');
  const engine = source.slice(source.indexOf('export class MapEngine'));
  /** A public method: two spaces, a name, a parenthesis — `private`, accessors and the
   *  constructor are not. The body runs to the first closing brace at the same indent. */
  const METHOD = /^ {2}(?!private |get |set |constructor)([a-zA-Z]+)\([\s\S]*?^ {2}\}$/gm;
  const methods = [...engine.matchAll(METHOD)].map(([body, name]) => ({ name: name!, body }));

  it('reads the engine rather than an empty list', () => {
    const names = methods.map((method) => method.name);
    expect(names).toContain('displayArcs');
    expect(names).toContain('showReach');
    expect(names).toContain('cameraDistance');
    expect(names.length).toBeGreaterThan(25);
  });

  it.each(methods.filter((method) => !READ_ONLY.has(method.name)))(
    '$name calls invalidate()',
    ({ body }) => {
      expect(body).toContain('this.invalidate();');
    },
  );

  it('lists as read-only only methods that exist', () => {
    const names = new Set(methods.map((method) => method.name));
    expect([...READ_ONLY].filter((name) => !names.has(name))).toEqual([]);
  });
});

describe('an airdrop longer than the settle window is declared to the loop', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, 'index.ts'), 'utf-8');

  it('keeps the frames coming while a packet falls or a plane flies its pass, and starts them from a stirring method', () => {
    expect(PARACHUTE_MS).toBeGreaterThan(SETTLE_MS);
    expect(source).toMatch(
      /this\.ink\.active \|\|\s+this\.parachutes\.active \|\|\s+this\.airdrops\.active/,
    );
    const burst = source.slice(source.indexOf('  inkBurst('));
    expect(burst.slice(0, burst.indexOf('\n  }\n'))).toMatch(/this\.invalidate\(\);[\s\S]*dropAt/);
    const drop = source.slice(source.indexOf('  private dropAt('));
    expect(drop.slice(0, drop.indexOf('\n  }\n'))).toMatch(
      /parachutes\.release[\s\S]*airdrops\.play/,
    );
  });
});

describe('a sweep longer than the settle window is declared to the loop (#249)', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, 'index.ts'), 'utf-8');

  it('keeps the frames coming while the front runs and a basin it reached beats', () => {
    expect(SWEEP_MS).toBeGreaterThan(SETTLE_MS);
    expect(source).toMatch(/this\.veil\.fading \|\|\s+this\.sweepMoving\(/);
  });
});

describe('a sequence longer than the settle window is declared to the loop (ADR 0036)', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, 'index.ts'), 'utf-8');

  it('draws the race beam fade inside the window of the invalidate() of show (#678)', () => {
    expect(BEAM_FADE_MS).toBeLessThan(SETTLE_MS);
  });

  it('keeps the frames coming while a taken point swaps its flame (#682), none after', () => {
    expect(FLAG_SWAP_MS).toBeGreaterThan(SETTLE_MS);
    expect(source).toMatch(/this\.masts\.swapping \|\|\s+this\.maquettes\.settling/);
  });

  it('keeps the frames coming while a copy plays, and a cue starts from a stirring method', () => {
    expect(barracksDoors({ caserne: [[0, 2000]] }).ms).toBeGreaterThan(SETTLE_MS);
    expect(source).toMatch(
      /this\.maquettes\.settling \|\|\s+this\.sequences\.active \|\|\s+this\.walks\.length > 0/,
    );
    const cue = source.slice(source.indexOf('  cue(cue: Cue)'));
    // A cue plays nothing itself: it stirs the loop, and its walk is laid out on a frame (#277).
    expect(cue.slice(0, cue.indexOf('\n  }\n'))).toMatch(
      /this\.invalidate\(\);[\s\S]*\.push\(\{ cue/,
    );
  });
});

describe("a plane's boarding is cued and played like a truck's (#502)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, 'index.ts'), 'utf-8');

  it('holds the pile and queues a boarding for a plane as for a truck', () => {
    const montee = source.slice(source.indexOf("      case 'montee':"));
    const body = montee.slice(0, montee.indexOf("      case 'dispersion':"));
    expect(body).not.toMatch(/landTransport/);
    expect(body).toMatch(/this\.standing\.expect\([\s\S]*this\.boardings\.push/);
  });

  it('declares the plank it draws to the loop, a sequence longer than SETTLE_MS', () => {
    expect(source).toMatch(/this\.moorings\.active \|\|\s+this\.planks\.length > 0 \|\|/);
  });
});

describe('a raze is declared to the loop, and copies its maquette before it goes (#326)', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, 'index.ts'), 'utf-8');

  it('keeps whole frames coming while one plays, and advances it at every image', () => {
    expect(RAZE_MS).toBeGreaterThan(SETTLE_MS);
    expect(source).toMatch(/this\.combats\.active \|\|\s+this\.razes\.active \|\|/);
    expect(source).toMatch(/this\.razes\.advance\(now\);/);
  });

  it('takes the copy of a razed maquette before the view that lost it rebuilds the lot, holds its place and asks a frame', () => {
    const display = source.slice(source.indexOf('  displayMaquettes('));
    expect(display.slice(0, display.indexOf('\n  }\n'))).toMatch(
      /razedOf\(this\.razing, maquettes\)[\s\S]*this\.razes\.play\([\s\S]*this\.maquettes\.hold\([\s\S]*this\.invalidate\(\);[\s\S]*this\.maquettes\.display\(maquettes\)/,
    );
  });

  it('gives its place back when it has fallen, and keeps its pool of light, not its glow, by night', () => {
    expect(source).toMatch(
      /this\.razes\.onEnded = \(id\) => \{[\s\S]*?this\.maquettes\.release\(id\);[\s\S]*?this\.invalidate\(\);/,
    );
    expect(source).toMatch(/this\.combats\.lights\(lit\);\s+this\.razes\.lights\(lit\);/);
    expect(source).toMatch(/root !== this\.combats\.group && root !== this\.razes\.group/);
  });
});

describe('a combat on the map is declared to the loop (#272)', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, 'index.ts'), 'utf-8');

  it('keeps the frames coming while one plays, asks a whole frame per held step, and starts from a stirring method', () => {
    expect(REPLAY_MS).toBeGreaterThan(SETTLE_MS);
    expect(source).toMatch(/this\.walks\.length > 0 \|\|\s+this\.combats\.active \|\|/);
    expect(source).toMatch(/if \(this\.combats\.advance\(.*\)\) this\.demand\.whole\(\);/);
    const cue = source.slice(source.indexOf('  cue(cue: Cue)'));
    expect(cue.slice(0, cue.indexOf('\n  }\n'))).toMatch(/this\.invalidate\(\);[\s\S]*playCombat/);
  });

  it('clears the combats on the map as a replay opens: the same combat would play twice', () => {
    const replay = source.slice(source.indexOf('  playReplay('));
    expect(replay.slice(0, replay.indexOf('\n  }\n'))).toMatch(
      /this\.invalidate\(\);\s+(\/\/.*\s+)*this\.combats\.clear\(\);/,
    );
  });
});

describe('a replay opened with the map motion cut (#483)', () => {
  it('holds the wreck, as the combats on the map do: the sea is not left empty', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, 'index.ts'), 'utf-8');
    const advance = source.slice(source.indexOf('  private advanceReplay('));
    expect(advance.slice(0, advance.indexOf('\n  }\n'))).toMatch(
      /replay\.scene\.final = this\.ambience\.motion === 'off';\s+replay\.scene\.show\(/,
    );
  });
});

describe('a dismantling is declared to the loop (#340)', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(join(here, 'index.ts'), 'utf-8');

  it('keeps whole frames coming while a pin tips and an area is erased', () => {
    expect(source).toMatch(/this\.razes\.active \|\|\s+this\.pins\.active \|\|/);
    // The hawsers of a hull that touches run past its sequence (#500).
    expect(source).toMatch(/this\.pins\.active \|\|\s+this\.moorings\.active \|\|/);
  });

  it('copies the pin a dismantled point leaves before the list drops it, and erases its area from a stirring method', () => {
    const pins = source.slice(source.indexOf('  displayPins('));
    expect(pins.slice(0, pins.indexOf('\n  }\n'))).toMatch(
      /razedOf\(this\.dismantling, pins\)[\s\S]*this\.pins\.leave\([\s\S]*this\.pins\.display\(pins\)/,
    );
    // A building razed from afar lets its pin tip the same way, by the same id (#465).
    expect(pins.slice(0, pins.indexOf('\n  }\n'))).toMatch(
      /razedOf\(this\.razing, pins\)[\s\S]*this\.pins\.leave\([\s\S]*this\.pins\.display\(pins\)/,
    );
    // In reduced motion the pin does not tip: a building razed from afar is ringed in ink where
    // it stood, as a raze up close is (#465).
    expect(pins.slice(0, pins.indexOf('\n  }\n'))).toMatch(
      /this\.pins\.leave\([\s\S]*this\.maquettes\.wholeOf\([\s\S]*this\.razes\.play\(/,
    );
    const erase = source.slice(source.indexOf('  eraseReach('));
    expect(erase.slice(0, erase.indexOf('\n  }\n'))).toMatch(
      /this\.invalidate\(\);[\s\S]*this\.ink\.eraseReach/,
    );
  });
});
