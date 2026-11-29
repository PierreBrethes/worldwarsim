/**
 * **Ce que la carte coûte, lu sur la machine du joueur** (`?mesure`). Le banc du conteneur rend
 * en logiciel : ses images par seconde ne disent rien d'une vraie carte graphique. Ce compteur
 * se lit à l'écran, sur la préproduction comme ailleurs, pour mesurer là où l'on joue.
 *
 * Il compte, entre deux lectures : les images dessinées, le temps de script de chacune (la
 * boucle de la carte, rendu compris, pas le GPU), et la plus longue attente entre deux tours de
 * boucle. Le navigateur appelle la boucle à chaque rafraîchissement de l'écran, image due ou
 * non : une attente bien plus longue qu'un rafraîchissement est une image sautée, que le
 * script, le GPU ou React l'aient retenue.
 *
 * Pure, sans horloge propre : l'instant est donné, pour se tester sans navigateur.
 */
export type FrameReading = {
  /** Seconds between the two readings. */
  readonly seconds: number;
  readonly drawn: number;
  /** Mean and worst script time of a drawn frame, in milliseconds. */
  readonly meanMs: number;
  readonly worstMs: number;
  /** The longest wait between two turns of the loop, in milliseconds. */
  readonly longestGapMs: number;
  /** Turns that came more than two refreshes (at 60 Hz) after the one before. */
  readonly stalls: number;
  /** Draw calls and triangles of the last drawn frame. */
  readonly calls: number;
  readonly triangles: number;
};

/** Two refreshes at 60 Hz: one late refresh is common, two in a row is a frame one sees jump. */
export const STALL_MS = 34;
/** A wait this long is a hidden tab, whose loop the browser stops, not a stall: a frozen
 *  second would show anyway, and a tab switch must not read as the worst frame of the hour. */
export const PAUSE_MS = 1000;

export class FrameMeter {
  private since: number;
  private lastBeat: number | null = null;
  private drawn = 0;
  private spent = 0;
  private worst = 0;
  private gap = 0;
  private stalls = 0;
  private calls = 0;
  private triangles = 0;

  constructor(now: number) {
    this.since = now;
  }

  /** A turn of the loop, drawn or not. */
  beat(now: number): void {
    if (this.lastBeat !== null) {
      const gap = now - this.lastBeat;
      if (gap < PAUSE_MS) {
        this.gap = Math.max(this.gap, gap);
        if (gap > STALL_MS) this.stalls++;
      }
    }
    this.lastBeat = now;
  }

  /** A frame drew, in `ms` of script. */
  frame(ms: number, calls: number, triangles: number): void {
    this.drawn++;
    this.spent += ms;
    this.worst = Math.max(this.worst, ms);
    this.calls = calls;
    this.triangles = triangles;
  }

  /** What came since the last reading, and a fresh count from here. */
  read(now: number): FrameReading {
    const reading: FrameReading = {
      seconds: (now - this.since) / 1000,
      drawn: this.drawn,
      meanMs: this.drawn === 0 ? 0 : this.spent / this.drawn,
      worstMs: this.worst,
      longestGapMs: this.gap,
      stalls: this.stalls,
      calls: this.calls,
      triangles: this.triangles,
    };
    this.since = now;
    this.drawn = 0;
    this.spent = 0;
    this.worst = 0;
    this.gap = 0;
    this.stalls = 0;
    return reading;
  }
}
