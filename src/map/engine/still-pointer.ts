/**
 * **A pointer left alone hovers nothing after the board opens** (#752). When the page changes
 * under a still pointer the browser tells its place again, as a move: the ground's card opened
 * where the « lancer » button had been, before the player had touched anything. Armed at the
 * opening, it holds every move that only repeats the first place heard, and lets go for good at
 * the first one that differs, or at a press.
 */
export class StillPointer {
  private waiting: 'no' | 'armed' | { readonly x: number; readonly y: number } = 'no';

  arm(): void {
    this.waiting = 'armed';
  }

  release(): void {
    this.waiting = 'no';
  }

  /** Whether this move is to be ignored: the pointer has not moved since the opening. */
  holds(x: number, y: number): boolean {
    if (this.waiting === 'no') return false;
    if (this.waiting === 'armed') {
      this.waiting = { x, y };
      return true;
    }
    if (this.waiting.x === x && this.waiting.y === y) return true;
    this.waiting = 'no';
    return false;
  }
}
