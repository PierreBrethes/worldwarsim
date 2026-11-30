import { createFileRoute } from '@tanstack/react-router';
import { askAhead, homeAsks } from '@/data/ahead';
import { readSession } from '@/data/session';
import { Home } from './-accueil/Home';

export const Route = createFileRoute('/accueil')({
  component: Home,
  /**
   * **The home arrives written** (#761): what it reads is asked for while the page before is
   * still on screen, and the page change waits for the answers, one second at most. In object
   * form: a bare function runs in the background for a page already seen, which would then show
   * before today's answers.
   */
  loader: { handler: () => askAhead(homeAsks(readSession())), staleReloadMode: 'blocking' },
});
