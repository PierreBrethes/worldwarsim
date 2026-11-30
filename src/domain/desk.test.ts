import { describe, expect, it } from 'vitest';
import { onDesk } from './desk';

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
