import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { READY_BOUND_MS } from '@/domain/entrance';

/**
 * **The board asked for ahead** (#751): its code and its geometry while the player is still on
 * the page before it, its view once the seat is known. Every loader is mocked: what is checked
 * is who is asked, and that no route loader runs.
 */
const loaders = vi.hoisted(() => ({
  loadGeometry: vi.fn(() => Promise.resolve()),
  loadNearAtlas: vi.fn(() => Promise.resolve()),
  loadRegionTypes: vi.fn(() => Promise.resolve()),
  loadRegionIndex: vi.fn(() => Promise.resolve()),
  personalBoard: vi.fn(),
  release: vi.fn(),
  watchQuery: vi.fn(),
}));
vi.mock('@/data/loadGame', () => ({ loadGeometry: loaders.loadGeometry }));
vi.mock('@/data/atlas', () => ({ loadNearAtlas: loaders.loadNearAtlas }));
vi.mock('@/domain/world', () => ({
  loadRegionTypes: loaders.loadRegionTypes,
  loadRegionIndex: loaders.loadRegionIndex,
}));
vi.mock('./PersonalBoard', () => {
  loaders.personalBoard();
  return { PersonalBoard: () => null };
});
vi.mock('@/data/convexClient', () => ({ convexClient: { watchQuery: loaders.watchQuery } }));

const { warmBoard, warmView } = await import('./warm');

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const board = { id: '/plateau' };
const router = () => ({
  loadRouteChunk: vi.fn(() => Promise.resolve()),
  preloadRoute: vi.fn(),
  routesByPath: { '/plateau': board },
});

beforeEach(() => {
  for (const loader of Object.values(loaders)) loader.mockClear();
  loaders.watchQuery.mockReturnValue({ onUpdate: () => loaders.release });
});
afterEach(() => vi.useRealTimers());

describe('warmBoard', () => {
  it('asks for the board’s code and geometry, and runs no loader: no seat is set yet', async () => {
    const pages = router();
    warmBoard(pages as never, { personalBoard: true });
    await settle();
    expect(pages.loadRouteChunk).toHaveBeenCalledWith(board);
    expect(pages.preloadRoute).not.toHaveBeenCalled();
    expect(loaders.loadGeometry).toHaveBeenCalledTimes(1);
    expect(loaders.loadNearAtlas).toHaveBeenCalledTimes(1);
    expect(loaders.loadRegionTypes).toHaveBeenCalledTimes(1);
    expect(loaders.loadRegionIndex).toHaveBeenCalledTimes(1);
    expect(loaders.personalBoard).toHaveBeenCalledTimes(1);
  });

  it('is mute when a file does not come: the board asks again', async () => {
    loaders.loadGeometry.mockReturnValueOnce(Promise.reject(new Error('offline')));
    const pages = router();
    pages.loadRouteChunk.mockReturnValueOnce(Promise.reject(new Error('offline')));
    warmBoard(pages as never, { personalBoard: false });
    await settle();
    expect(loaders.loadNearAtlas).toHaveBeenCalled();
  });
});

describe('warmView', () => {
  const seat = { token: 'jeton', seasonId: 'saison' } as never;

  it('subscribes with the board’s own arguments, and lets go once the board has its own', () => {
    vi.useFakeTimers();
    warmView(seat);
    expect(loaders.watchQuery).toHaveBeenCalledTimes(1);
    expect(loaders.watchQuery.mock.calls[0]?.[1]).toEqual({ token: 'jeton', seasonId: 'saison' });
    vi.advanceTimersByTime(READY_BOUND_MS - 1);
    expect(loaders.release).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(loaders.release).toHaveBeenCalledTimes(1);
  });
});
