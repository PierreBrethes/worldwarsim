import { describe, expect, it } from 'vitest';
import { SHEET_LIFT_MS, liftHoldOf, onDesk } from './desk';

describe('onDesk', () => {
  it('lays sign-in, home, founding, lobby and invitation on the desk', () => {
    for (const page of ['/connexion', '/accueil', '/fonder', '/salon', '/rejoindre/K7Q2PX']) {
      expect(onDesk(page), page).toBe(true);
    }
  });

  it('leaves the pages with a backdrop of their own off it', () => {
    for (const page of ['/', '/credits', '/plateau', '/edition/abc', '/rejoindre', '/salon/x']) {
      expect(onDesk(page), page).toBe(false);
    }
  });
});

describe('liftHoldOf', () => {
  it('holds a change between two pages of the desk for the lift', () => {
    expect(liftHoldOf({ from: '/accueil', to: '/fonder', motion: 'full' })).toBe(SHEET_LIFT_MS);
    expect(liftHoldOf({ from: '/connexion', to: '/accueil', motion: 'reduced' })).toBe(
      SHEET_LIFT_MS,
    );
  });

  it('holds nothing toward the board, whose veil covers the page', () => {
    expect(liftHoldOf({ from: '/accueil', to: '/plateau', motion: 'full' })).toBe(0);
    expect(liftHoldOf({ from: '/salon', to: '/plateau', motion: 'full' })).toBe(0);
  });

  it('holds nothing to or from a page off the desk', () => {
    expect(liftHoldOf({ from: '/accueil', to: '/credits', motion: 'full' })).toBe(0);
    expect(liftHoldOf({ from: '/credits', to: '/accueil', motion: 'full' })).toBe(0);
    expect(liftHoldOf({ from: '/edition/abc', to: '/accueil', motion: 'full' })).toBe(0);
  });

  it('holds nothing when the page stays, or when there is none yet', () => {
    expect(liftHoldOf({ from: '/fonder', to: '/fonder', motion: 'full' })).toBe(0);
    expect(liftHoldOf({ from: undefined, to: '/accueil', motion: 'full' })).toBe(0);
  });

  it('holds nothing with animations off: nothing moves, so nothing waits', () => {
    expect(liftHoldOf({ from: '/accueil', to: '/fonder', motion: 'off' })).toBe(0);
  });
});
