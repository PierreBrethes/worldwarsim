import { Group, Mesh, Vector3 } from 'three';
import type { LonLat } from '@/domain/geo';
import type { Fx, MapMotion } from '@/domain/map-motion';
import type { AmbientLayer } from './ambience';
import type { WorldFrame } from './frame';
import { PALETTE } from './palette';
import { dashPitch, Ribbon, RibbonMaterial, ribbonWidth } from './route-ribbon';

/** **Une boucle de tournée** (ADR 0028) : le chargement, ses dépôts dans l'ordre — ceux que ce
 *  tour saute, pleins, marqués —, et retour. En tracé, elle est encore à l'encre pointillée. */
export type TourLoop = {
  /** La troupe qui la court ; aucune tant qu'on la trace. */
  readonly troopId?: string;
  readonly base: LonLat;
  readonly stops: ReadonlyArray<{ readonly at: LonLat; readonly skipped: boolean }>;
  readonly tracing: boolean;
};

/** **Les boucles à poser** : calque éteint (#723), seule la boucle qu'on trace reste dessinée, on
 *  ne trace pas à l'aveugle ; et celle du transport sélectionné (#725), qu'on regarde. */
export function inkedLoops(
  loops: ReadonlyArray<TourLoop>,
  shown: boolean,
  selected: ReadonlyArray<string> = [],
): ReadonlyArray<TourLoop> {
  return shown
    ? loops
    : loops.filter(
        (loop) => loop.tracing || (loop.troopId !== undefined && selected.includes(loop.troopId)),
      );
}

/** **L'encre d'un trait** : `flowing`, une boucle qui tourne, ses tirets défilent dans le sens du
 *  camion ; `faint`, le détour par un dépôt sauté, pointillé pâle et posé ; `still`, ce qu'on
 *  trace et la route courue avant un cap changé, pointillé posé. Pâle et posé, le sauté se lit
 *  encore à part quand le mouvement de la carte est réduit ou coupé. */
export type StrokeInk = 'flowing' | 'faint' | 'still';
type Stroke = { readonly points: ReadonlyArray<LonLat>; readonly ink: StrokeInk };

/** **Les traits d'une boucle**, du chargement aux dépôts dans l'ordre et retour : c'est le sens
 *  du camion, celui où défilent les tirets. */
export function strokesOf({ base, stops, tracing }: TourLoop): ReadonlyArray<Stroke> {
  const points = [base, ...stops.map((stop) => stop.at), base];
  const skipped = [false, ...stops.map((stop) => stop.skipped), false];
  const strokes: Array<{ points: Array<LonLat>; ink: StrokeInk }> = [];
  for (let i = 1; i < points.length; i += 1) {
    const ink: StrokeInk = tracing ? 'still' : skipped[i - 1]! || skipped[i]! ? 'faint' : 'flowing';
    const last = strokes[strokes.length - 1];
    if (last?.ink === ink) last.points.push(points[i]!);
    else strokes.push({ points: [points[i - 1]!, points[i]!], ink });
  }
  return strokes;
}

const WIDTH = 0.04;
const FLOOR_PX = 3;
const LIFT = 0.01;
const INK = { color: PALETTE.border, opacity: 0.8 };
const FAINT_INK = { color: PALETTE.border, opacity: 0.45 };
/** **Le défilé des tirets**, en pixels par seconde à l'écran : sous les fils des mouvements
 *  (`DRIFT_CEILING_PX_S`, 6), une tournée est une routine, elle ne doit pas crier plus fort
 *  qu'une colonne en marche. @a-mesurer */
export const TOUR_DRIFT_PX_S = 4;
/** Au pas du vent (`ribbons.ts`, 30) : la carte dessine déjà ces images, la tournée n'en ajoute
 *  aucune tant qu'il souffle. */
const TOUR_HZ = 30;
/** Un onglet revenu au premier plan ne rattrape pas son retard d'un bond. */
const MAX_STEP_S = 0.1;
/** **Un liseré de papier** sous l'encre, comme les fils (`thread.ts`) : la nuit, une encre sombre
 *  sur un sol sombre ne se lit plus. */
const CASING_INK = { color: PALETTE.paper, opacity: 0.7 };
const CASING_BLEED_PX = 1.6;
/** Au-dessus du sol et des voiles, sous les fils des mouvements (`thread.ts`, 9 et plus). */
const TOUR_RANK = 5;
const TOUR_CASING_RANK = 4.5;

/**
 * **Les tournées tracées à l'encre**, chez soi seulement : une ligne fermée par boucle, dont les
 * tirets défilent dans le sens du camion quand elle tourne (Pierre, 02/12 : le trait plein était
 * « brut »), pâle et posée par un dépôt sauté, posée tant qu'on la trace. Le défilé est une couche
 * d'ambiance (`Ambience`) : il n'avance qu'un uniforme, sans géométrie refaite ni React, au pas du
 * vent, et se fige quand le mouvement de la carte est réduit ou coupé.
 */
export class TourInk implements AmbientLayer {
  readonly group = new Group();
  readonly fx: Fx = 'ink';
  readonly hz = TOUR_HZ;
  private readonly flowing = new RibbonMaterial({
    width: WIDTH,
    floorPx: FLOOR_PX,
    covered: INK,
    remaining: INK,
    dashed: true,
  });
  private readonly faint = new RibbonMaterial({
    width: WIDTH,
    floorPx: FLOOR_PX,
    covered: FAINT_INK,
    remaining: FAINT_INK,
    dashed: true,
  });
  private readonly still = new RibbonMaterial({
    width: WIDTH,
    floorPx: FLOOR_PX,
    covered: INK,
    remaining: INK,
    dashed: true,
  });
  private readonly casing = new RibbonMaterial({
    width: WIDTH,
    floorPx: FLOOR_PX,
    bleedPx: CASING_BLEED_PX,
    covered: CASING_INK,
    remaining: CASING_INK,
  });
  private key = '';
  private unitsPerPixel = 1;
  private lastTime = Number.NaN;

  constructor(private readonly board: WorldFrame) {
    this.group.renderOrder = TOUR_RANK;
  }

  /** `runs` : **la route courue avant un cap changé** (Doctrine du porte-avions, #449), en
   *  pointillés jusqu'au coude, de la même encre posée. */
  show(loops: ReadonlyArray<TourLoop>, runs: ReadonlyArray<ReadonlyArray<LonLat>> = []): void {
    const key = JSON.stringify([loops, runs]);
    if (key === this.key) return;
    this.key = key;
    for (const child of [...this.group.children]) {
      if (child instanceof Ribbon) child.geometry.dispose();
      child.removeFromParent();
    }
    const lines: ReadonlyArray<ReadonlyArray<Stroke>> = [
      ...loops.map(strokesOf),
      ...runs.map((points) => [{ points, ink: 'still' as const }]),
    ];
    for (const strokes of lines) {
      // A loop's dashes run on from one stroke to the next: its distance is the whole loop's.
      let start = 0;
      for (const stroke of strokes) {
        const lifted = stroke.points.map((point) => {
          const at = this.board.projectLonLat(point);
          return new Vector3(at.x, at.y + LIFT, at.z);
        });
        this.lay(lifted, this.inkOf(stroke.ink), start);
        for (let i = 1; i < lifted.length; i += 1) start += lifted[i]!.distanceTo(lifted[i - 1]!);
      }
    }
  }

  private lay(lifted: ReadonlyArray<Vector3>, material: RibbonMaterial, start: number): void {
    const ribbon = new Ribbon(lifted, material, start);
    ribbon.renderOrder = TOUR_RANK;
    ribbon.frustumCulled = false;
    const backing = new Mesh(ribbon.geometry, this.casing);
    backing.renderOrder = TOUR_CASING_RANK;
    backing.frustumCulled = false;
    this.group.add(backing, ribbon);
  }

  animate(unitsPerPixel: number, screenHeight: number): void {
    this.unitsPerPixel = unitsPerPixel;
    if (this.group.children.length === 0) return;
    const drawn = ribbonWidth(WIDTH, FLOOR_PX, unitsPerPixel);
    for (const material of this.materials()) {
      material.viewHeight = screenHeight;
      material.pitch = dashPitch(drawn);
    }
  }

  /** Nothing flows: the beat asks for no frame. */
  idle(): boolean {
    return !this.group.children.some(
      (child) => child instanceof Ribbon && child.material === this.flowing,
    );
  }

  /** The dashes drift on by a speed on screen, accumulated: a zoom notch changes the pitch, and
   *  a phase recomputed from the hour would jump with it. */
  frame(time: number, motion: MapMotion): void {
    const elapsed = Number.isNaN(this.lastTime) ? 0 : time - this.lastTime;
    this.lastTime = time;
    if (motion !== 'full' || elapsed <= 0) return;
    this.flowing.phase = flowedPhase(
      this.flowing.phase,
      Math.min(elapsed, MAX_STEP_S),
      this.flowing.pitch / this.unitsPerPixel,
    );
  }

  private inkOf(ink: StrokeInk): RibbonMaterial {
    return ink === 'flowing' ? this.flowing : ink === 'faint' ? this.faint : this.still;
  }

  private materials(): ReadonlyArray<RibbonMaterial> {
    return [this.flowing, this.faint, this.still, this.casing];
  }

  dispose(): void {
    this.show([]);
    for (const material of this.materials()) material.dispose();
    this.group.removeFromParent();
  }
}

/** **Le pas d'un tiret qui défile** : la part du pas de tiret parcourue en `seconds` à
 *  `TOUR_DRIFT_PX_S`, le pas mesuré en pixels. */
export const flowedPhase = (phase: number, seconds: number, pitchPx: number): number =>
  pitchPx > 0 ? (phase + (TOUR_DRIFT_PX_S * seconds) / pitchPx) % 1 : phase;
