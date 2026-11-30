import { beforeEach, expect, it, vi } from 'vitest';
import type { Seat } from '@/data/session';

/**
 * **The table's figurines, asked for as soon as the lobby says who sits** (#761). The lobby's
 * answer is the witness's; what is read is which images are asked for.
 */
const lobby = vi.hoisted(() => ({ answer: undefined as unknown, refused: false }));
vi.mock('@/data/convexClient', () => ({
  convexClient: {
    watchQuery: () => ({
      localQueryResult: () => {
        if (lobby.refused) throw new Error('NO_SEAT');
        return lobby.answer;
      },
    }),
  },
}));
vi.mock('@/emblems/units/manifest', () => ({
  spriteUrl: (nation: string | null) =>
    nation === 'atlantis' ? null : `/figurines/${nation}.webp`,
}));

const asked: string[] = [];
vi.stubGlobal(
  'Image',
  class {
    set src(url: string) {
      asked.push(url);
    }
  },
);

const { warmFigures } = await import('./figures');

const SEAT = { token: 'jeton', seasonId: 'season-1' } as unknown as Seat;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  asked.length = 0;
  lobby.answer = undefined;
  lobby.refused = false;
});

it('asks for the figurine of each nation seated, and of none for a seat still to choose', async () => {
  lobby.answer = { players: [{ nation: 'france' }, { nation: null }, { nation: 'japan' }] };
  warmFigures(SEAT);
  await settle();
  expect(asked).toEqual(['/figurines/france.webp', '/figurines/japan.webp']);
});

it('asks for nothing a nation has no figurine for', async () => {
  lobby.answer = { players: [{ nation: 'atlantis' }] };
  warmFigures(SEAT);
  await settle();
  expect(asked).toEqual([]);
});

it('asks for nothing while the lobby has not answered, or when it refuses: the page will', async () => {
  warmFigures(SEAT);
  lobby.refused = true;
  warmFigures(SEAT);
  await settle();
  expect(asked).toEqual([]);
});
