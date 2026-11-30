// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { ConvexProvider, type ConvexReactClient } from 'convex/react';
import { getFunctionName } from 'convex/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fr } from '@/i18n/fr';
import { homeAsks } from '@/data/ahead';
import { announceArrival, takeArrival } from '@/data/arrival';
import { dismissEntrance, entranceNow } from '@/data/entrance';
import { forgetSeat, keepSession, readSeat } from '@/data/session';
import { ConnectedHome } from './Home';

/**
 * The board asked for ahead is `warm.test.ts`'s to check: here the home only has to ask. Left
 * real, the warm-up subscribes on the backend a developer's `.env.local` names.
 */
const warm = vi.hoisted(() => ({ warmBoard: vi.fn(), warmView: vi.fn() }));
vi.mock('../-plateau/warm', () => warm);

/**
 * The neighbours' code asked for ahead is `ahead.test.ts`'s to check: here the page only has to
 * ask. Left real, it would load the pages of the real route tree.
 */
const ahead = vi.hoisted(() => ({ warmPages: vi.fn() }));
vi.mock('@/data/ahead', async (original) => ({
  ...(await original<typeof import('@/data/ahead')>()),
  ...ahead,
}));

beforeEach(() => keepSession('jeton'));
afterEach(() => {
  cleanup();
  dismissEntrance();
  warm.warmBoard.mockClear();
  warm.warmView.mockClear();
  ahead.warmPages.mockClear();
  forgetSeat();
  takeArrival();
});
vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));

const CONCLUDED_AT = Date.UTC(2026, 10, 3, 14);

/** Une Mondiale conclue encore là, et l'archive de la sienne et d'une autre, détruite. */
const SEAT = {
  seasonId: 'season-here',
  code: 'HERE01',
  mode: 'mondiale',
  theatre: null,
  status: 'concluded',
  createdAt: 0,
  concludedAt: CONCLUDED_AT,
  launchedAt: 0,
  durationHours: 240,
  winnerNation: 'france',
  defeated: false,
  nation: 'france',
  creator: false,
  maximum: 8,
  players: 3,
  playableRegion: 'europe',
  table: [],
  orders: { scheduledAt: null },
  listing: null,
};
const edition = (seasonId: string, editionId: string, code: string) => ({
  editionId,
  seasonId,
  code,
  concludedAt: CONCLUDED_AT,
  playableRegion: 'europe',
  verdict: { reason: 'points', winnerNation: 'france' },
  nation: 'germany',
  rank: 2,
  nations: 3,
});

/** Une Mondiale qui court, et un salon qui attend : les deux parties qu'un joueur peut tenir. */
const WAR = { ...SEAT, seasonId: 'season-war', code: 'WAR002', status: 'launched' };
const LOBBY = {
  ...SEAT,
  seasonId: 'season-lobby',
  code: 'LOB003',
  status: 'lobby',
  nation: null,
  table: [
    { nickname: 'Pierre', nation: null, ready: false, creator: true, mine: true, seenAt: null },
  ],
};

function mount(seats: ReadonlyArray<object> = [SEAT], listings: ReadonlyArray<object> = []) {
  const join = vi.fn((_reference: unknown, _args: unknown) =>
    Promise.resolve({ seasonId: 'season-listed' }),
  );
  const answers: Record<string, unknown> = {
    'seasons:listings': listings,
    'accounts:me': { nickname: 'Pierre' },
    'accounts:seats': seats,
    'finalEdition:recent': [
      edition('season-here', 'edition-here', 'HERE01'),
      ...['GONE02', 'GONE03', 'GONE04', 'GONE05'].map((code) =>
        edition(`season-${code}`, `edition-${code}`, code),
      ),
    ],
  };
  /** What the page reads, as `name {args}`: its loader asks for the same ahead (#761). */
  const readings: string[] = [];
  const client = {
    watchQuery: (query: Parameters<typeof getFunctionName>[0], args: unknown) => {
      readings.push(`${getFunctionName(query)} ${JSON.stringify(args)}`);
      return {
        localQueryResult: () => answers[getFunctionName(query)],
        onUpdate: () => () => {},
        journal: () => undefined,
      };
    },
    mutation: join,
  } as unknown as ConvexReactClient;
  const root = createRootRoute({ component: Outlet });
  const home = createRoute({
    getParentRoute: () => root,
    path: '/accueil',
    component: ConnectedHome,
  });
  const read = createRoute({
    getParentRoute: () => root,
    path: '/edition/$id',
    component: function Read() {
      return <p>édition {read.useParams().id}</p>;
    },
  });
  const witness = (path: string) =>
    createRoute({ getParentRoute: () => root, path, component: () => <p>{path}</p> });
  const invitation = createRoute({
    getParentRoute: () => root,
    path: '/rejoindre/$code',
    component: function Invitation() {
      return <p>invitation {invitation.useParams().code}</p>;
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([home, read, invitation, witness('/plateau'), witness('/salon')]),
    history: createMemoryHistory({ initialEntries: ['/accueil'] }),
  });
  render(
    <ConvexProvider client={client}>
      <RouterProvider router={router} />
    </ConvexProvider>,
  );
  return Object.assign(router, { join, readings });
}

it('montre les dernières éditions finales, sans doubler la saison encore là', async () => {
  mount();
  await screen.findByText(fr.finalEdition.recent.title);
  expect(screen.queryByText(/saison HERE01/)).toBeNull();
  /** Trois, comptés après la saison encore là : le serveur en rend plus pour les articles. */
  for (const code of ['GONE02', 'GONE03', 'GONE04'])
    expect(screen.getByText(new RegExp(`saison ${code}`))).toBeTruthy();
  expect(screen.queryByText(/saison GONE05/)).toBeNull();
});

it('ouvre l’édition depuis l’article d’une saison conclue qui a son archive', async () => {
  mount();
  fireEvent.click(await screen.findByRole('button', { name: fr.home.readBack }));
  await waitFor(() => expect(screen.getByText('édition edition-here')).toBeTruthy());
});

/**
 * **Le joueur qui revient n'a rien à cliquer quand une seule partie l'attend** : l'adresse nue
 * et la connexion annoncent une arrivée, et l'accueil mène droit à la place — plateau ou salon —
 * sans montrer sa une.
 */
it('mène droit au plateau qui arrive avec une seule guerre en cours', async () => {
  announceArrival();
  const router = mount([WAR, SEAT]);

  await waitFor(() => expect(router.state.location.pathname).toBe('/plateau'));
  expect(readSeat()?.seasonId).toBe('season-war');
  expect(screen.queryByText(fr.finalEdition.recent.title)).toBeNull();
  // Through the entrance too: the nation is named while its board comes.
  expect(entranceNow()?.card).toMatchObject({ kind: 'resume', name: 'France' });
  expect(warm.warmBoard).toHaveBeenCalledWith(router, { personalBoard: true });
  expect(warm.warmView).toHaveBeenCalledWith({ token: 'jeton', seasonId: 'season-war' });
});

it('mène droit au salon qui arrive avec un seul salon ouvert', async () => {
  announceArrival();
  const router = mount([LOBBY]);

  await waitFor(() => expect(router.state.location.pathname).toBe('/salon'));
  expect(readSeat()?.seasonId).toBe('season-lobby');
});

it('montre la une à qui arrive avec deux parties, ou aucune', async () => {
  announceArrival();
  const router = mount([WAR, LOBBY]);

  expect(await screen.findByRole('button', { name: fr.home.resumeAs('France') })).toBeTruthy();
  expect(router.state.location.pathname).toBe('/accueil');
});

/** Venu du plateau ou d'un salon qu'on quitte, on voulait sa une : rien n'emmène ailleurs. */
it('garde à l’accueil qui y vient sans arriver, même avec une seule partie', async () => {
  const router = mount([WAR]);

  expect(await screen.findByRole('button', { name: fr.home.resumeAs('France') })).toBeTruthy();
  expect(router.state.location.pathname).toBe('/accueil');
});

/**
 * **A resumed war goes through the entrance** (#751): the launch's seal is not played again, but
 * the front page no longer cuts to a black loading screen. The seat is kept at the click, the
 * nation's card is handed to the veil in the front page's own words, the sheet lifts, and the
 * board opens once the veil covers the page.
 */
it('resumes a war through the entrance: its nation’s card, then the board once covered', async () => {
  const router = mount([WAR]);

  const article = await screen.findByRole('button', { name: fr.home.resumeAs('France') });
  // The board's files are asked for while the front page is read, its view at the click.
  expect(warm.warmBoard).toHaveBeenCalledWith(router, { personalBoard: true });
  expect(warm.warmView).not.toHaveBeenCalled();
  fireEvent.click(article);

  expect(warm.warmView).toHaveBeenCalledWith({ token: 'jeton', seasonId: 'season-war' });
  expect(readSeat()?.seasonId).toBe('season-war');
  expect(entranceNow()).toMatchObject({
    phase: 'covering',
    card: { kind: 'resume', name: 'France', seed: expect.stringContaining(fr.modes.mondiale.name) },
  });
  expect(router.state.location.pathname).toBe('/accueil');
  expect(document.querySelector('.front-wrap')?.classList.contains('leaving')).toBe(true);

  await waitFor(() => expect(router.state.location.pathname).toBe('/plateau'));
  expect(entranceNow()?.phase).toBe('held');
});

/**
 * **One seat is resumed at a time, and the click can be taken back**: the sheet that lifts
 * answers nothing more — a key on another article would keep that seat under a veil that names
 * the first — and it comes back when the passage is given up.
 */
const OTHER_WAR = { ...WAR, seasonId: 'season-other', code: 'WAR004', nation: 'germany' };

it('answers nothing more once a seat is resumed: the board that comes is the first one’s', async () => {
  mount([WAR, OTHER_WAR]);
  const wrap = () => document.querySelector('.front-wrap');
  const first = await screen.findByRole('button', { name: fr.home.resumeAs('France') });
  expect(wrap()?.hasAttribute('inert')).toBe(false);

  fireEvent.click(first);
  expect(wrap()?.hasAttribute('inert')).toBe(true);
  // jsdom lets a click through an inert sheet: the order itself is refused.
  fireEvent.click(screen.getByRole('button', { name: fr.home.resumeAs('Allemagne') }));

  expect(readSeat()?.seasonId).toBe('season-war');
  expect(entranceNow()?.card).toMatchObject({ kind: 'resume', name: 'France' });
  expect(warm.warmView).toHaveBeenCalledTimes(1);
});

it('puts the sheet back when the passage is given up', async () => {
  mount([WAR]);
  fireEvent.click(await screen.findByRole('button', { name: fr.home.resumeAs('France') }));
  const wrap = document.querySelector('.front-wrap');
  expect(wrap?.classList.contains('leaving')).toBe(true);

  act(() => dismissEntrance());

  expect(wrap?.classList.contains('leaving')).toBe(false);
  expect(wrap?.hasAttribute('inert')).toBe(false);
});

it('opens a lobby from its article without any veil', async () => {
  const router = mount([LOBBY]);

  fireEvent.click(await screen.findByRole('button', { name: fr.home.toLobby }));

  await waitFor(() => expect(router.state.location.pathname).toBe('/salon'));
  expect(entranceNow()).toBeNull();
  // No board is a click away from a front page that holds a lobby alone.
  expect(warm.warmBoard).not.toHaveBeenCalled();
  expect(warm.warmView).not.toHaveBeenCalled();
});

it('ouvre l’invitation au sixième caractère du code, et offre de fonder', async () => {
  const router = mount([]);

  expect(
    (await screen.findAllByRole('link', { name: fr.home.foundSubmit }))[0]?.getAttribute('href'),
  ).toBe('/fonder');
  fireEvent.change(screen.getByLabelText(fr.home.codeLabel), { target: { value: 'k7q2px' } });

  await waitFor(() => expect(router.state.location.pathname).toBe('/rejoindre/K7Q2PX'));
});

it('ouvre l’invitation d’un lien collé dans le coupon', async () => {
  const router = mount([]);

  fireEvent.change(await screen.findByLabelText(fr.home.codeLabel), {
    target: { value: 'https://exemple.test/rejoindre/k7q2px?depuis=sms' },
  });

  await waitFor(() => expect(router.state.location.pathname).toBe('/rejoindre/K7Q2PX'));
});

/**
 * **La une et le salon disent la même chose de la même place** (`tableStepOf`) : le « prêt » du
 * fondateur part avec son lancement, la une ne le lui réclame donc pas — elle l'attend pour
 * lancer, dès que les autres sont prêts.
 */
it('attend le fondateur pour lancer, jamais pour son « prêt »', async () => {
  const seated = (rest: object) => ({
    nickname: 'Léa',
    nation: 'germany',
    ready: true,
    creator: false,
    mine: false,
    seenAt: null,
    ...rest,
  });
  mount([
    {
      ...LOBBY,
      creator: true,
      nation: 'france',
      table: [
        seated({ nickname: 'Pierre', nation: 'france', ready: false, creator: true, mine: true }),
        seated({}),
      ],
    },
  ]);

  expect(await screen.findByText(new RegExp(fr.home.waitingLaunch))).toBeTruthy();
  expect(screen.queryByText(new RegExp(fr.home.waitingReady))).toBeNull();
});

/** **Les petites annonces** (#654) : de quoi décider, et l'entrée en un geste, droit au salon. */
it('lit les petites annonces et prend place depuis l’une d’elles', async () => {
  const at = Date.now() + 25 * 3_600_000;
  const router = mount(
    [SEAT],
    [
      {
        code: 'ADS001',
        founder: 'Ysé',
        players: 2,
        minimum: 4,
        maximum: 8,
        departureAt: null,
        durationHours: 168,
      },
      {
        code: 'ADS002',
        founder: 'Koval',
        players: 5,
        minimum: 4,
        maximum: 6,
        departureAt: at,
        durationHours: 120,
      },
    ],
  );
  await screen.findByText(fr.home.listings.title);
  expect(screen.getByText(fr.home.listings.waiting(2))).toBeTruthy();
  expect(screen.getByText(fr.home.listings.seats(5, 6))).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: fr.home.listings.joinAria('Koval') }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/salon'));
  expect(router.join.mock.calls[0]?.[1]).toMatchObject({ code: 'ADS002' });
});

it('dit qu’aucune Mondiale n’est publiée plutôt qu’un blanc', async () => {
  mount();
  expect(await screen.findByText(fr.home.listings.none)).toBeTruthy();
});

/**
 * **The home arrives written** (#761): its loader asks ahead for what the page reads, with the
 * same arguments, and the page finds the answers at its first render. A reading added to the
 * page and not to `homeAsks` would bring the empty desk back.
 */
it('reads at its first render exactly what its loader asks for ahead', async () => {
  const { readings } = mount();
  await screen.findByText(fr.finalEdition.recent.title);

  const asked = homeAsks('jeton').map(
    ({ query, args }) => `${getFunctionName(query)} ${JSON.stringify(args)}`,
  );
  expect([...new Set(readings)].sort()).toEqual(asked.sort());
});

it('asks for the code of the pages one goes to from the home: founding and the lobby', async () => {
  const router = mount();
  await screen.findByText(fr.finalEdition.recent.title);
  expect(ahead.warmPages).toHaveBeenCalledWith(router, ['/fonder', '/salon']);
});

it('asks for no page when the home only leads straight to the seat that waits', async () => {
  announceArrival();
  const router = mount([WAR, SEAT]);
  await waitFor(() => expect(router.state.location.pathname).toBe('/plateau'));
  expect(ahead.warmPages).not.toHaveBeenCalled();
});
