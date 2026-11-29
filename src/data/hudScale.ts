import { useSyncExternalStore } from 'react';
import { applyHudScale, forgetHudScale, keepHudScale, readHudScale } from './settings';

const subscribers = new Set<() => void>();
let applied: number | null = null;

function subscribe(listener: () => void): () => void {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

/** Read, never kept here: without a choice the zoom is the window's, and the window changes. */
export const useHudScale = (): number => useSyncExternalStore(subscribe, readHudScale);

function settle(): void {
  const scale = readHudScale();
  if (scale === applied) return;
  applied = scale;
  applyHudScale(scale);
  for (const subscriber of subscribers) subscriber();
}

export function setHudScale(percent: number): void {
  keepHudScale(percent);
  settle();
}

export function resetHudScale(): void {
  forgetHudScale();
  settle();
}

/** Before the first render, then at each resize: a window dragged from a desk screen to a
 *  laptop's takes the zoom its new width holds (#749). */
export function followWindow(): void {
  settle();
  window.addEventListener('resize', settle);
}
