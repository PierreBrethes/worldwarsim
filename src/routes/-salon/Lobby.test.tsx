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
import { ConvexError } from 'convex/values';
import { afterEach, expect, it, vi } from 'vitest';
import { clockLabel, fr, placeLabel } from '@/i18n/fr';
import { lobbyAsks } from '@/data/ahead';
import { dismissEntrance, entranceNow } from '@/data/entrance';
import { invitationUrl } from '@/domain/off-season';
import { forgetSession, keepSeat, keepSession, readSeat, type Seat } from '@/data/session';
import { FIRST_SEVEN } from '@/domain/strategic-points';
import { THEATRE_DRAW } from '@/domain/operation-order';
import { WORLD_BOX } from '@/emblems/EngravedMap';
import { PHONE } from '@/shell/viewport';
import { ConnectedLobby } from './Lobby';

/**
 * The board asked for ahead is `warm.test.ts`'s to check: here the lobby only has to ask. Left
 * real, the warm-up subscribes on the backend a developer's `.env.local` names.
 */
const warm = vi.hoisted(() => ({ warmBoard: vi.fn(), warmView: vi.fn() }));
vi.mock('../-plateau/warm', () => warm);

/** jsdom n'évalue aucune requête média et ne mesure rien. */
const noMedia = (query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
});
vi.stubGlobal('matchMedia', noMedia);
afterEach(() => {
  cleanup();
  forgetSession();
  dismissEntrance();
  warm.warmBoard.mockClear();
  warm.warmView.mockClear();
  vi.useRealTimers();
  vi.stubGlobal('matchMedia', noMedia);
});
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);

const SEAT = { token: 'jeton', seasonId: 'season-1' } as unknown as Seat;
const REST = { startMinutes: 1320, endMinutes: 300 };
const player = (
  id: string,
  rest: {
    nation?: string | null;
    ready?: boolean;
    creator?: boolean;
    mine?: boolean;
    bot?: boolean;
  } = {},
) => ({
  id,
  nickname: id,
  creator: false,
  nation: null as string | null,
  ready: false,
  bot: false,
  mine: false,
  restWindow: REST,
  seenAt: null,
  ...rest,
});

/** Un salon de Mondiale tel que `seasons.lobby` le sert, vu du siège `mine`. */
const lobbyOf = (players: ReturnType<typeof player>[], over: object = {}) => {
  const me = players.find((entry) => entry.mine)!;
  return {
    code: 'K7Q2PX',
    status: 'lobby',
    mode: 'mondiale',
    theatre: null,
    launchRefusal: null,
    listing: null,
    maximum: 8,
    durationHours: 168,
    orders: { scheduledAt: null, remind: null, hqCaptureHours: 12, seatCap: null },
    playableRegion: 'europe',
    points: FIRST_SEVEN,
    me: {
      nickname: me.nickname,
      creator: me.creator,
      nation: me.nation,
      ready: me.ready,
      restWindow: REST,
    },
    players,
    ...over,
  };
};

/** `answer` : ce que le serveur répond à une mutation ; il peut aussi changer le salon servi. */
function mount(
  players: ReturnType<typeof player>[],
  answer: (
    name: string,
    serve: (lobby: ReturnType<typeof lobbyOf>) => void,
  ) => Promise<unknown> = () => Promise.resolve(null),
  over: object = {},
) {
  const answers: Record<string, unknown> = {
    'seasons:lobby': lobbyOf(players, over),
    'messages:recent': { messages: [], readAt: 0, direct: [] },
  };
  const listeners = new Set<() => void>();
  const serve = (lobby: ReturnType<typeof lobbyOf>) => {
    answers['seasons:lobby'] = lobby;
    listeners.forEach((notify) => notify());
  };
  const mutation = vi.fn((reference: unknown, _args: unknown) =>
    answer(getFunctionName(reference as Parameters<typeof getFunctionName>[0]), serve),
  );
  /** What the page reads, as `name {args}`: its loader asks for the same ahead (#761). */
  const read: string[] = [];
  const client = {
    watchQuery: (query: Parameters<typeof getFunctionName>[0], args: unknown) => {
      read.push(`${getFunctionName(query)} ${JSON.stringify(args)}`);
      return {
        localQueryResult: () => answers[getFunctionName(query)],
        onUpdate: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        journal: () => undefined,
      };
    },
    mutation,
    action: mutation,
  } as unknown as ConvexReactClient;
  const root = createRootRoute({ component: Outlet });
  const salon = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <ConnectedLobby seat={SEAT} />,
  });
  const board = createRoute({
    getParentRoute: () => root,
    path: '/plateau',
    component: () => <p>plateau</p>,
  });
  /** The home comes when the test says so: what the lobby does meanwhile is what is read. */
  let homeArrives = (): void => {};
  const homeReady = new Promise<void>((resolve) => {
    homeArrives = resolve;
  });
  const home = createRoute({
    getParentRoute: () => root,
    path: '/accueil',
    loader: () => homeReady,
    component: () => <p>accueil</p>,
  });
  const router = createRouter({
    routeTree: root.addChildren([salon, board, home]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <ConvexProvider client={client}>
      <RouterProvider router={router} />
    </ConvexProvider>,
  );
  const sent = () =>
    mutation.mock.calls.map(([reference, args]) => [
      getFunctionName(reference as Parameters<typeof getFunctionName>[0]),
      args,
    ]);
  return { sent, serve, router, homeArrives, read };
}

/** Les boutons de la place : ce que la table me propose de faire, hors drapeaux et télégraphe. */
const actions = () =>
  [...document.querySelectorAll('.sl-act button')].map((button) => button.textContent);

/**
 * **Une phrase, une action** : à chaque état la table dit ce qu'elle attend de moi, et n'offre
 * qu'un geste — celui que `tableStepOf` désigne.
 */
it('asks a newcomer for a nation, with no button but the flags', async () => {
  mount([player('Pierre', { creator: true, nation: 'france' }), player('Léa', { mine: true })]);

  expect(await screen.findByText(fr.table.sayNation(false))).toBeTruthy();
  expect(actions()).toEqual([]);
  expect(screen.getAllByRole('radio')).toHaveLength(8);
});

it('offers a guest who has a nation his « prêt », and nothing else', async () => {
  const { sent } = mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: 'germany' }),
  ]);

  expect(await screen.findByText(fr.table.sayReady)).toBeTruthy();
  expect(actions()).toEqual([fr.table.readyStamp]);
  fireEvent.click(screen.getByRole('button', { name: fr.table.readyStamp }));

  await waitFor(() => expect(sent()).toEqual([['players:declareReady', { ...SEAT, ready: true }]]));
});

it('lets a ready guest wait, and take his « prêt » back', async () => {
  mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: 'germany', ready: true }),
  ]);

  expect(await screen.findByText(fr.table.allReadyFounder('Pierre'))).toBeTruthy();
  expect(actions()).toEqual([fr.table.readyLift]);
});

/** **Inviter tient en un geste** : le lien part au presse-papiers, et le bouton le dit. */
it('has a founder alone invite: one click copies the invitation link', async () => {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  mount([player('Pierre', { creator: true, mine: true, nation: 'france' })]);

  expect(await screen.findByText(fr.table.waitingFor([fr.table.waitSecond]))).toBeTruthy();
  expect(actions()).toEqual([fr.table.inviteNow(false)]);
  fireEvent.click(screen.getByRole('button', { name: fr.table.inviteNow(false) }));

  expect(writeText).toHaveBeenCalledWith(invitationUrl(window.location.origin, 'K7Q2PX'));
  expect((await screen.findAllByText(fr.table.linkSent)).length).toBeGreaterThan(0);
});

/** Au doigt, le même geste ouvre la feuille de partage du téléphone, le lien dedans. */
it('shares the invitation link through the phone’s own sheet under a finger', async () => {
  const share = vi.fn((_shared: { url: string }) => Promise.resolve());
  vi.stubGlobal('navigator', { ...navigator, share });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(pointer: coarse)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  mount([player('Pierre', { creator: true, mine: true, nation: 'france' })]);

  fireEvent.click(await screen.findByRole('button', { name: fr.table.inviteNow(true) }));

  expect(share).toHaveBeenCalledOnce();
  expect(share.mock.calls[0]?.[0].url).toBe(invitationUrl(window.location.origin, 'K7Q2PX'));
});

it('makes the empty chairs one card, which invites too', async () => {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: 'germany', ready: true }),
  ]);

  fireEvent.click(await screen.findByRole('button', { name: new RegExp(fr.home.freeSeats(6)) }));

  expect(writeText).toHaveBeenCalledOnce();
});

it('has the founder wait for the others’ « prêt », never for his own', async () => {
  mount([
    player('Pierre', { creator: true, mine: true, nation: 'france' }),
    player('Léa', { nation: 'germany' }),
  ]);

  expect(await screen.findByText(fr.table.waitingFor([fr.table.waitReady(1)]))).toBeTruthy();
  expect(actions()).toEqual([]);
});

/**
 * **Le fondateur tamponne en lançant** : un clic, deux ordres dans l'ordre — son « prêt », puis
 * le lancement —, chacun par sa porte du serveur.
 */
it('launches in one click once the others are ready: the founder’s « prêt », then the launch', async () => {
  const { sent } = mount([
    player('Pierre', { creator: true, mine: true, nation: 'france' }),
    player('Léa', { nation: 'germany', ready: true }),
  ]);

  expect(await screen.findByText(fr.table.allReadyYou)).toBeTruthy();
  expect(actions()).toEqual([fr.table.launchSeason]);
  fireEvent.click(screen.getByRole('button', { name: fr.table.launchSeason }));

  await waitFor(() =>
    expect(sent()).toEqual([
      ['players:declareReady', { ...SEAT, ready: true }],
      ['seasons:launch', SEAT],
    ]),
  );
});

/**
 * Le « prêt » du fondateur n'est jamais attendu : si le lancement tombe après lui (un invité a
 * repris le sien), l'écran dit le refus et ne lui offre pas de le lever.
 */
it('says a refused launch and does not offer the founder to lift a « prêt » nobody waits for', async () => {
  const founder = player('Pierre', { creator: true, mine: true, nation: 'france' });
  const { sent } = mount(
    [founder, player('Léa', { nation: 'germany', ready: true })],
    (name, serve) => {
      if (name === 'players:declareReady') {
        serve(
          lobbyOf([
            { ...founder, ready: true },
            player('Léa', { nation: 'germany', ready: false }),
          ]),
        );
        return Promise.resolve(null);
      }
      return Promise.reject(new ConvexError({ code: 'PLAYERS_NOT_READY', details: {} }));
    },
  );

  fireEvent.click(await screen.findByRole('button', { name: fr.table.launchSeason }));

  await waitFor(() => expect(sent().map(([name]) => name)).toContain('seasons:launch'));
  expect((await screen.findByRole('alert')).textContent).toMatch(/prêt/i);
  expect(screen.queryByRole('button', { name: fr.table.readyLift })).toBeNull();
});

it('says who holds a nation instead of handing it over', async () => {
  const { sent } = mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true }),
  ]);

  const taken = await screen.findByRole('radio', { name: /France/ });
  expect(taken.getAttribute('title')).toBe(fr.table.takenBy('Pierre'));
  fireEvent.click(taken);
  fireEvent.click(screen.getByRole('radio', { name: /Italie/ }));

  await waitFor(() =>
    expect(sent()).toEqual([['players:reserveNation', { ...SEAT, nation: 'italy' }]]),
  );
});

it('copies the game code from its cartouche', async () => {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  mount([player('Pierre', { creator: true, mine: true })]);

  fireEvent.click(await screen.findByRole('button', { name: fr.table.copyCodeAria('K7Q2PX') }));

  expect(writeText).toHaveBeenCalledWith('K7Q2PX');
});

/** **La fiche s'écrit dans le cartouche** : au survol, au focus, ou à défaut la nation choisie. */
const cartouche = () => document.querySelector('.cartouche')!;

it('writes the sheet of the token under the pointer in the map cartouche, and the rest state otherwise', async () => {
  mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: null }),
  ]);

  await screen.findByRole('radiogroup');
  expect(cartouche().textContent).toContain(fr.table.restHint);

  const germany = screen.getByRole('radio', { name: new RegExp(fr.table.shortNation.germany) });
  fireEvent.mouseEnter(germany);
  expect(cartouche().textContent).toContain('Berlin');
  expect(cartouche().textContent).toContain(fr.nationAssets.blitzkrieg.name);
  expect(cartouche().textContent).toContain(fr.table.sheetNeighbours);

  fireEvent.mouseLeave(germany);
  expect(cartouche().textContent).toContain(fr.table.restHint);
});

it('says on a taken nation’s sheet who holds it, and opens the sheet at the focus too', async () => {
  mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: null }),
  ]);

  await screen.findByRole('radiogroup');
  fireEvent.focus(screen.getByRole('radio', { name: new RegExp(fr.table.shortNation.france) }));

  expect(cartouche().textContent).toContain(fr.table.heldBy('Pierre'));
  expect(cartouche().textContent).toContain(fr.table.classicNation);
});

it('writes the chosen nation’s sheet when nothing is hovered, and keeps the Blitz cartouche', async () => {
  mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: 'japan' }),
  ]);

  await screen.findByRole('radiogroup');
  expect(cartouche().textContent).toContain('Tokyo');
  expect(cartouche().textContent).toContain(fr.nationAssets.carrierDoctrine.name);
});

/** **Au téléphone** (sous 760 px) : le registre des huit remplace les jetons, un toucher regarde. */
const onPhone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === PHONE || query === '(pointer: coarse)',
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
const row = (nation: keyof typeof fr.table.shortNation) =>
  screen.getByRole('radio', { name: new RegExp(`^${fr.nations[nation]}`) });

it('on a phone, a touch reads a nation and only « Prendre » reserves it', async () => {
  onPhone();
  const { sent } = mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: null }),
  ]);

  await screen.findByRole('radiogroup');
  expect(screen.getAllByRole('radio')).toHaveLength(8);
  expect(document.querySelector('.token')).toBeNull();
  fireEvent.click(row('germany'));
  expect(sent()).toEqual([]);
  expect(document.querySelector('.sheet-name')?.textContent).toBe(fr.table.phoneSheets.europe);
  expect(screen.getByText(fr.table.freeSay('germany'))).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: fr.table.take('germany') }));
  await waitFor(() =>
    expect(sent()).toEqual([['players:reserveNation', { ...SEAT, nation: 'germany' }]]),
  );
});

it('on a phone, a second touch lets the nation go, and a taken one offers nothing', async () => {
  onPhone();
  const { sent } = mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: null }),
  ]);

  await screen.findByRole('radiogroup');
  fireEvent.click(row('japan'));
  expect(screen.getByRole('button', { name: fr.table.take('japan') })).toBeTruthy();
  fireEvent.click(row('japan'));
  expect(screen.queryByRole('button', { name: fr.table.take('japan') })).toBeNull();
  expect(document.querySelector('.sheet-name')?.textContent).toBe(fr.table.world1940);

  fireEvent.click(row('france'));
  expect(screen.queryByRole('button', { name: fr.table.take('france') })).toBeNull();
  expect(screen.getByText(fr.table.takenSay('france', 'Pierre'))).toBeTruthy();
  expect(sent()).toEqual([]);
});

it('on a phone, a nation already mine offers no « Prendre »', async () => {
  onPhone();
  mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: 'japan' }),
  ]);

  await screen.findByRole('radiogroup');
  fireEvent.click(row('japan'));
  expect(screen.queryByRole('button', { name: fr.table.take('japan') })).toBeNull();
});

/** **Un Blitz au théâtre tiré** n'a pas de théâtre : la carte garde le monde entier, sans teinte. */
it('keeps the whole world and no tint on a Blitz whose theatre is still to be drawn', async () => {
  const tinted = () => document.querySelectorAll('use[href^="#os-n-"]').length;
  mount([player('Pierre', { creator: true, nation: 'france' }), player('Léa', { mine: true })]);
  await screen.findByRole('radiogroup');
  expect(tinted()).toBeGreaterThan(0);
  cleanup();

  mount(
    [player('Pierre', { creator: true, nation: 'france' }), player('Léa', { mine: true })],
    undefined,
    { mode: 'blitz', theatre: THEATRE_DRAW },
  );
  await screen.findByRole('radiogroup');
  expect(tinted()).toBe(0);
  const [x0, , width] = document
    .querySelector('.sl-map svg[viewBox]')!
    .getAttribute('viewBox')!
    .split(' ')
    .map(Number);
  const [west, , east] = WORLD_BOX;
  expect(x0).toBeLessThanOrEqual(west + 180);
  expect(x0! + width!).toBeGreaterThanOrEqual(east + 180);
});

/**
 * **Une annonce part seule** (#654) : ni « prêt » ni lancement ; la table dit ce qui manque pour
 * fixer le départ, puis l'heure, que chaque inscrit lit.
 */
it('at a listed lobby asks no « prêt », and says what the departure waits for', async () => {
  mount(
    [
      player('Pierre', { creator: true, nation: 'france' }),
      player('Léa', { mine: true, nation: 'germany' }),
    ],
    undefined,
    { listing: { minimum: 4, departureAt: null } },
  );

  expect(await screen.findByText(fr.table.sayListedShort(2, 4))).toBeTruthy();
  expect(actions()).toEqual([]);
});

it('at a listed lobby whose departure is fixed, gives every seat the hour', async () => {
  const at = Date.now() + 26 * 3_600_000;
  mount(
    [
      player('Pierre', { creator: true, mine: true, nation: 'france' }),
      player('Léa', { nation: 'germany' }),
    ],
    undefined,
    { listing: { minimum: 2, departureAt: at } },
  );

  expect(await screen.findByRole('timer')).toBeTruthy();
  expect(actions()).toEqual([]);
  expect(screen.getByText(fr.table.listedYes)).toBeTruthy();
});

it('lets the founder list his Mondiale from the order, by the same order the server takes', async () => {
  const { sent } = mount([player('Pierre', { creator: true, mine: true, nation: 'france' })]);

  fireEvent.click(await screen.findByRole('button', { name: fr.table.edit }));
  fireEvent.click(screen.getByRole('button', { name: fr.table.listOn }));

  await waitFor(() => expect(sent()).toEqual([['seasons:configure', { ...SEAT, listed: true }]]));
});

/** **Des bots au salon** (#704) : le fondateur d'une Mondiale en assoit un d'un geste. */
it('offers the founder of a Mondiale with a free seat to seat a bot, by the server’s own door', async () => {
  const { sent } = mount([player('Pierre', { creator: true, mine: true, nation: 'france' })]);

  fireEvent.click(await screen.findByRole('button', { name: new RegExp(fr.table.addBot) }));

  await waitFor(() => expect(sent()).toEqual([['bots:add', SEAT]]));
});

it('offers no bot to a guest, to a full table, nor to a Blitz', async () => {
  mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: 'germany' }),
  ]);
  await screen.findByText('Léa');
  expect(screen.queryByRole('button', { name: new RegExp(fr.table.addBot) })).toBeNull();
  cleanup();

  mount([player('Pierre', { creator: true, mine: true, nation: 'france' })], undefined, {
    maximum: 1,
  });
  await screen.findByText('Pierre');
  expect(screen.queryByRole('button', { name: new RegExp(fr.table.addBot) })).toBeNull();
  cleanup();

  mount([player('Pierre', { creator: true, mine: true, nation: 'france' })], undefined, {
    mode: 'blitz',
    theatre: 'europe',
  });
  await screen.findByText('Pierre');
  expect(screen.queryByRole('button', { name: new RegExp(fr.table.addBot) })).toBeNull();
});

it('marks a bot at the table, and lets the founder alone take it off', async () => {
  const { sent } = mount([
    player('Pierre', { creator: true, mine: true, nation: 'france' }),
    player('Bot1', { nation: 'uk', ready: true, bot: true }),
  ]);

  const card = (await screen.findAllByText('Bot1'))
    .map((name) => name.closest('.seat'))
    .find(Boolean)!;
  expect(card.querySelector('.seat-tag')?.textContent).toBe(fr.table.bot);
  fireEvent.click(screen.getByRole('button', { name: fr.table.removeBot('Bot1') }));
  await waitFor(() => expect(sent()).toEqual([['bots:remove', { ...SEAT, playerId: 'Bot1' }]]));
  cleanup();

  mount([
    player('Pierre', { creator: true, nation: 'france' }),
    player('Léa', { mine: true, nation: 'germany' }),
    player('Bot1', { nation: 'uk', ready: true, bot: true }),
  ]);
  await screen.findAllByText('Bot1');
  expect(screen.queryByRole('button', { name: fr.table.removeBot('Bot1') })).toBeNull();
});

/**
 * **The launch is the veil's** (#751): the lobby hands it its card and the way to the board, and
 * stays as the players were looking at it while the seal falls. It used to play the ceremony
 * itself, over a table that changed under the seal, then cut to a black loading screen.
 */
const TABLE = [
  player('Pierre', { creator: true, mine: true, nation: 'france', ready: true }),
  player('Léa', { nation: 'germany', ready: true }),
];

it('hands a launch to the entrance above the pages, with what its title says', async () => {
  const { serve } = mount(TABLE);
  await screen.findByText(fr.table.allReadyYou);
  expect(entranceNow()).toBeNull();

  act(() => serve(lobbyOf(TABLE, { status: 'launched' })));

  await waitFor(() =>
    expect(entranceNow()?.card).toEqual({
      kind: 'launch',
      region: placeLabel('mondiale', null, fr.launchSequence.world),
      pace: clockLabel(168),
      players: 2,
    }),
  );
});

it('asks for the board ahead: its files at a table that can launch, its view as the seal falls', async () => {
  const { serve, router } = mount(TABLE);
  await screen.findByText(fr.table.allReadyYou);
  expect(warm.warmBoard).toHaveBeenCalledWith(router, { personalBoard: true });
  expect(warm.warmView).not.toHaveBeenCalled();

  act(() => serve(lobbyOf(TABLE, { status: 'launched' })));

  await waitFor(() => expect(warm.warmView).toHaveBeenCalledWith(SEAT));
});

it('asks for nothing at a table that cannot launch yet', async () => {
  mount([
    player('Pierre', { creator: true, mine: true, nation: 'france' }),
    player('Léa', { nation: 'germany' }),
  ]);
  await screen.findByText(fr.table.waitingFor([fr.table.waitReady(1)]));
  expect(warm.warmBoard).not.toHaveBeenCalled();
});

it('leaves the table as it was under the seal, then goes to the board once it is covered', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const { serve, router } = mount(TABLE);
  await screen.findByText(fr.table.allReadyYou);

  act(() => serve(lobbyOf(TABLE, { status: 'launched' })));
  await waitFor(() => expect(entranceNow()?.phase).toBe('covering'));

  expect(screen.getByText(fr.table.allReadyYou)).toBeTruthy();
  expect(actions()).toEqual([fr.table.launchSeason]);
  expect(router.state.location.pathname).toBe('/');

  act(() => {
    vi.advanceTimersByTime(1700);
  });
  await waitFor(() => expect(router.state.location.pathname).toBe('/plateau'));
});

it('plays the launch for whoever opens the lobby of a season already at war', async () => {
  mount(TABLE, undefined, { status: 'launched' });
  await waitFor(() => expect(entranceNow()?.card.kind).toBe('launch'));
});

/**
 * **Quitting keeps the seat until the home has taken the table's place** (#760): forgotten at
 * the click, the lobby had no seat left to show and the table was gone before it could lift.
 */
it('leaves the table on the desk, seat in hand, until the home has come', async () => {
  keepSession('jeton');
  keepSeat('season-1' as Seat['seasonId']);
  const { router, homeArrives } = mount([player('moi', { mine: true, creator: true })]);
  fireEvent.click(await screen.findByRole('button', { name: fr.lobby.quit }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/accueil'));

  expect(screen.getByRole('button', { name: fr.lobby.quit })).toBeTruthy();
  expect(readSeat()).not.toBeNull();

  act(() => homeArrives());
  await screen.findByText('accueil');
  await waitFor(() => expect(readSeat()).toBeNull());
});

/**
 * **The lobby arrives with its table** (#761): its loader asks ahead for what the page reads,
 * with the same arguments, and for the account the door reads before any guarded page. A reading
 * added to the page and not to `lobbyAsks` would bring « Ouverture du salon… » back.
 */
it('reads at its first render exactly what its loader asks for ahead, the door’s account aside', async () => {
  const { read } = mount([player('moi', { mine: true, creator: true })]);
  await screen.findByRole('button', { name: fr.lobby.quit });

  const asked = lobbyAsks(SEAT).map(
    ({ query, args }) => `${getFunctionName(query)} ${JSON.stringify(args)}`,
  );
  const door = `accounts:me ${JSON.stringify({ token: SEAT.token })}`;
  expect([...new Set(read), door].sort()).toEqual(asked.sort());
});
