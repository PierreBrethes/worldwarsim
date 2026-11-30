import { createFileRoute } from '@tanstack/react-router';
import { askAhead, lobbyAsks } from '@/data/ahead';
import { errorCode } from '@/data/errors';
import { readSeat } from '@/data/session';
import { ErrorScreen } from '@/shell/ErrorScreen';
import { StaleSeat } from '@/shell/StaleSeat';
import { warmFigures } from './-salon/figures';
import { Lobby } from './-salon/Lobby';

export const Route = createFileRoute('/salon')({
  component: Lobby,
  /**
   * **The lobby arrives with its table** (#761), as the home does (`accueil.tsx`); its
   * figurines are asked for once the table has answered, and hold no page. A dead seat is an
   * answer too: the page says it, and leads home (`LobbyError`).
   */
  loader: {
    handler: async () => {
      const seat = readSeat();
      await askAhead(lobbyAsks(seat));
      if (seat !== null) warmFigures(seat);
    },
    staleReloadMode: 'blocking',
  },
  errorComponent: ({ error, reset }) => <LobbyError error={error} reset={reset} />,
});

/** Une place morte au salon n'est pas une panne : on l'oublie et on rentre à l'accueil. */
function LobbyError({ error, reset }: { error: unknown; reset: () => void }) {
  const code = errorCode(error);
  if (code === 'NO_SEAT' || code === 'SEASON_GONE') return <StaleSeat to="/accueil" />;
  return <ErrorScreen error={error} reset={reset} />;
}
