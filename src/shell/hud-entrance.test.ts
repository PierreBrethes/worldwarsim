import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HUD_ENTER_MS } from '@/domain/entrance';

/**
 * **The HUD comes in last, in one block** (#752): held while the veil covers and the camera comes
 * down, then the band from the top, the column and the stock band from the foot, the rest in a
 * fade. The store only writes `data-entry` on the root; the sheet does the rest, so the sheet and
 * the pieces' marks are what is read here.
 */
const src = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(src, path), 'utf8');
const sheet = read('styles/entrance.css');

/** The declarations of the first rule whose selector holds `selector`. */
function rule(selector: string): string {
  const at = sheet.indexOf(selector);
  if (at === -1) throw new Error(`no rule for ${selector}`);
  const open = sheet.indexOf('{', at);
  return sheet.slice(open + 1, sheet.indexOf('}', open));
}

const ms = (text: string): ReadonlyArray<number> =>
  [...text.matchAll(/(\d+)ms/g)].map(([, value]) => Number(value));

const HELD = "[data-entry='held'] .hud:not([data-enter='always'])";
const FROM_TOP = "[data-entry='entering'] .hud[data-enter='top']";
const FROM_FOOT = "[data-entry='entering'] .hud[data-enter='foot']";
const FADE = "[data-entry='entering'] .hud:not([data-enter])";

describe('the HUD while the veil holds', () => {
  it('is hidden where it stands: the shell reads its boxes to publish the board’s edges', () => {
    expect(rule(HELD)).toContain('visibility: hidden');
    expect(rule(HELD)).not.toMatch(/transform|translate|display/);
  });

  it('shows nothing of a part that writes its own visibility, as the aimed bubble does', () => {
    expect(rule(HELD)).toContain('opacity: 0');
    expect(read('routes/-plateau/TileCue.tsx')).toContain("style.visibility = 'visible'");
  });

  it('never hides a notification: it is read over the veil', () => {
    expect(read('shell/notifications.tsx')).toContain('data-enter="always"');
  });

  it('never hides the briefing, whose dark ground shows as soon as the veil lifts', () => {
    expect(read('routes/-plateau/BriefingSheet.tsx')).toContain('data-enter="always"');
  });
});

describe('the HUD’s entrance', () => {
  it('brings the band from the top, the foot from below, and the rest in a fade', () => {
    expect(rule(FROM_TOP)).toContain('hud-from-top');
    expect(rule(FROM_FOOT)).toContain('hud-from-foot');
    expect(rule(FADE)).toContain('transition: opacity');
  });

  it('is over, last fade included, when the store ends the passage', () => {
    for (const part of [FROM_TOP, FROM_FOOT, FADE]) {
      const total = ms(rule(part)).reduce((sum, value) => sum + value, 0);
      expect(total, part).toBeGreaterThan(0);
      expect(total, part).toBeLessThanOrEqual(HUD_ENTER_MS);
    }
  });

  it('follows the motion setting: reduced slides nothing, cut plays nothing', () => {
    expect(rule("[data-motion='reduced'].on-board[data-entry='entering']")).toContain(
      'animation-name: surface-fade',
    );
    const cut = rule("[data-motion='off'].on-board[data-entry] .hud");
    expect(cut).toContain('animation: none');
    expect(cut).toContain('transition: none');
  });

  it.each([
    ['shell/Reglette.tsx', 'top'],
    ['shell/NarrowBand.tsx', 'top'],
    ['shell/SurfaceColumn.tsx', 'foot'],
    ['shell/foot.tsx', 'foot'],
    ['routes/-plateau/PersonalBoard.tsx', 'foot'],
  ])('%s comes in from the %s', (file, edge) => {
    expect(read(file)).toContain(`data-enter="${edge}"`);
  });

  it('marks both bands of the personal board, the desk’s and the phone’s', () => {
    expect(read('routes/-plateau/PersonalBoard.tsx').match(/data-enter="foot"/g)).toHaveLength(2);
  });
});

describe('what the entrance waits for', () => {
  it('the personal board’s code: the stock band alone is not what the veil lifts on', () => {
    expect(read('routes/plateau.tsx')).toMatch(
      /fallback=\{\s*<>\s*<HoldEntrance \/>\s*<FootBar view=\{view\} \/>\s*<\/>\s*\}/,
    );
  });
});

describe('what waits for the entrance to end', () => {
  it('the first steps’ bubble on the map', () => {
    expect(read('routes/plateau.tsx')).toContain('cue={entering ? null : mapCue}');
  });
});
