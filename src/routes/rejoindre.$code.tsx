import { createFileRoute } from '@tanstack/react-router';
import { askAhead, invitationAsks } from '@/data/ahead';
import { readSession } from '@/data/session';
import { Invitation } from './-rejoindre/Invitation';

export const Route = createFileRoute('/rejoindre/$code')({
  component: Invitation,
  /** **The invitation arrives with its telegram** (#761), as the home does (`accueil.tsx`). */
  loader: {
    handler: ({ params }) => askAhead(invitationAsks(params.code, readSession())),
    staleReloadMode: 'blocking',
  },
});
