// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWEEP_MS, SWEEP_RANGE_KM, sweepCandidates } from '@/domain/deposit-sweep';
import type { LonLat } from '@/domain/geo';
import type { PlayerView } from '@/domain/player-view';
import type { MapEngine, SweepTag } from './engine';
import { fr } from '@/i18n/fr';
import { clearOf, givenWay, RUNNING_OPACITY, SweepOverlay } from './SweepOverlay';

vi.mock('@/data/mapMotion', () => ({ useMapMotion: () => 'full' }));

const view = {
  me: { nation: 'france', construction: null, constructionQueue: [], buildings: [], outposts: [] },
  surveyedInstallations: [],
} as unknown as PlayerView;
const BRUSSELS: LonLat = [4.35, 50.85];

/** A map that only says where it looks and hands the overlay its tags. */
function fakeEngine() {
  const engine = {
    onSweep: undefined as ((tags: ReadonlyArray<SweepTag> | null) => void) | undefined,
    sweepOrigin: () => BRUSSELS,
    sweepDeposits: vi.fn(),
    regionAtLonLat: () => null,
    journeyTo: vi.fn(),
  };
  return engine;
}

/**
 * **Chaque cartouche tient 12 s depuis que le front atteint son bassin** (#249, maquette
 * `radar.js`) : un cartouche atteint tard ne part pas avec le premier.
 */
describe('SweepOverlay', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('keeps each name twelve seconds from the moment its basin is reached', () => {
    const engine = fakeEngine();
    const onEnd = vi.fn();
    const candidates = sweepCandidates(view, 'coal', []);
    render(
      <SweepOverlay
        engine={engine as unknown as MapEngine}
        sweep={{ nonce: 1, species: 'coal', candidates }}
        onEnd={onEnd}
      />,
    );
    const [first, second] = engine.sweepDeposits.mock.calls[0]![0].targets as {
      id: string;
    }[];
    const tag = (id: string): SweepTag => ({
      id,
      x: 100,
      y: 100,
      off: false,
      angle: 0,
      radius: 12,
    });
    act(() => engine.onSweep!([tag(first!.id)]));
    act(() => void vi.advanceTimersByTime(2000));
    act(() => engine.onSweep!([tag(first!.id), tag(second!.id)]));
    act(() => void vi.advanceTimersByTime(10_500));
    expect(screen.getAllByRole('button')).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('stands faded while the wave runs, full at its end or under the pointer', () => {
    const engine = fakeEngine();
    render(
      <SweepOverlay
        engine={engine as unknown as MapEngine}
        sweep={{ nonce: 1, species: 'coal', candidates: sweepCandidates(view, 'coal', []) }}
        onEnd={vi.fn()}
      />,
    );
    const [first] = engine.sweepDeposits.mock.calls[0]![0].targets as { id: string }[];
    act(() =>
      engine.onSweep!([{ id: first!.id, x: 100, y: 100, off: false, angle: 0, radius: 12 }]),
    );
    act(() => void vi.advanceTimersByTime(100));
    const card = screen.getByRole('button');
    expect(card.style.opacity).toBe(String(RUNNING_OPACITY));
    fireEvent.pointerEnter(card);
    expect(card.style.opacity).toBe('1');
    fireEvent.pointerLeave(card);
    expect(card.style.opacity).toBe(String(RUNNING_OPACITY));
    act(() => void vi.advanceTimersByTime(SWEEP_MS));
    expect(card.style.opacity).toBe('1');
  });

  it('says the wave running, each basin it reaches, then what it found', () => {
    const engine = fakeEngine();
    const said: (string | null)[] = [];
    render(
      <SweepOverlay
        engine={engine as unknown as MapEngine}
        sweep={{ nonce: 1, species: 'coal', candidates: sweepCandidates(view, 'coal', []) }}
        onEnd={vi.fn()}
        onStatus={(status) => said.push(status)}
      />,
    );
    act(() => void vi.advanceTimersByTime(3100));
    expect(said[0]).toBe(fr.sweep.running('coal', 0));
    expect(said).toContain(fr.sweep.running('coal', 1));
    expect(said.at(-1)).toBe(fr.sweep.found('coal', 3));
  });

  it('says none in range once the wave has run out', () => {
    const engine = fakeEngine();
    const said: (string | null)[] = [];
    render(
      <SweepOverlay
        engine={engine as unknown as MapEngine}
        sweep={{ nonce: 1, species: 'coal', candidates: [] }}
        onEnd={vi.fn()}
        onStatus={(status) => said.push(status)}
      />,
    );
    act(() => void vi.advanceTimersByTime(3100));
    expect(said.at(-1)).toBe(fr.sweep.noneShort('coal', SWEEP_RANGE_KM));
  });
});

describe('clearOf', () => {
  const buttons = { left: 1370, right: 1420, top: 570, bottom: 880 };
  it('moves an edge card left of the map buttons it would cover', () => {
    expect(clearOf({ left: 1200, right: 1432, top: 580, bottom: 620 }, buttons)).toBe(1362 - 1432);
  });
  it('leaves a card clear of them where it is', () => {
    expect(clearOf({ left: 1200, right: 1432, top: 300, bottom: 340 }, buttons)).toBe(0);
    expect(clearOf({ left: 600, right: 800, top: 820, bottom: 880 }, buttons)).toBe(0);
  });
});

/** Au zoom d'ouverture, trois bassins voisins posaient leurs cartouches l'un sur l'autre (02/12). */
describe('givenWay', () => {
  const card = (left: number, top: number) => ({ left, right: left + 150, top, bottom: top + 40 });
  it('slides a later card under those it would cover, past each in turn', () => {
    const first = card(600, 410);
    const second = card(650, 456);
    expect(givenWay(card(620, 420), [first], 880)).toBe(410 + 40 + 4 - 420);
    expect(givenWay(card(620, 420), [first, second], 880)).toBe(456 + 40 + 4 - 420);
  });
  it('slides it up instead when the band at the foot would stop it', () => {
    expect(givenWay(card(620, 800), [card(600, 790)], 850)).toBe(790 - 4 - 840);
  });
  it('leaves a card that covers nothing where it is', () => {
    expect(givenWay(card(620, 420), [card(800, 420)], 880)).toBe(0);
  });
});
