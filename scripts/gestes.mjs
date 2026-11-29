/**
 * **La suite des gestes** (#353) : chaque geste du joueur, joué au bureau puis au doigt sur une
 * démo neuve, et l'état qui le suit affirmé des deux côtés — le serveur (`api.view.playerView`)
 * et l'écran (un nœud du DOM ou l'état du moteur).
 *
 *     PLAYWRIGHT_DIR=/chemin/pw npm run gestes -- [--profil bureau|telephone] [--heure instant]
 *       [--sortie dossier] [--seul motif]
 *
 * Prérequis de `npm run capture` : Docker levé, fonctions déployées, `npm run dev` sur :5173, ou
 * sur le port que nomme `GESTES_ORIGIN` (un clone dont le client tourne à côté de celui de Pierre). La
 * suite fonde elle-même sa démo, une par profil (`demo-mondiale.mjs --pile-mixte --deux-camions
 * --passagers`), et ne tourne pas dans `npm run verifier` : la CI n'a ni backend ni démo. Un geste qui échoue
 * laisse sa capture dans `--sortie` ; le code de sortie dit s'il en reste un.
 *
 * La souris porte du bouton premier : le moteur ne lève une pièce que de lui, quel que soit le
 * réglage des boutons (`armCarry`), et aucun geste de la liste ne passe par la rose.
 */
/* global document, innerWidth, innerHeight, history, location, getComputedStyle -- les fonctions passées à `page.evaluate` tournent dans la page. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '../convex/_generated/api.js';
import { chromiumPath } from './chromium.mjs';
import { boardEntered } from './entree-plateau.mjs';
import { hourOf } from './capture-cible.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? fallback : args[at + 1];
};
const root = fileURLToPath(new URL('..', import.meta.url));
const out = option('sortie', `${tmpdir()}/gestes`);
mkdirSync(out, { recursive: true });
const heure = hourOf(option('heure'));
const only = option('seul', null) === null ? null : new RegExp(option('seul'), 'i');
const profiles = option('profil', null) === null ? ['bureau', 'telephone'] : [option('profil')];

const dir = process.env.PLAYWRIGHT_DIR;
if (!dir)
  throw new Error('PLAYWRIGHT_DIR absent : dossier hors dépôt où `npm i playwright-core@1.58`');
const { chromium } = createRequire(`${dir}/`)('playwright-core');
const executablePath = chromiumPath();

const env = Object.fromEntries(
  (existsSync(`${root}.env.local`) ? readFileSync(`${root}.env.local`, 'utf8') : '')
    .split('\n')
    .map((line) => line.match(/^([A-Z_]+)=(.*)$/))
    .filter(Boolean)
    .map(([, key, value]) => [key, value.trim()]),
);
/** Le backend de la démo, lu comme elle le lit : le mot de passe du compte `a` n'en part pas. */
const backend = process.env.VITE_CONVEX_URL ?? env.VITE_CONVEX_URL;
if (!backend) throw new Error('VITE_CONVEX_URL absent (.env.local)');
if (!['127.0.0.1', 'localhost'].includes(new URL(backend).hostname))
  throw new Error(`Refus : ${backend} n'est pas un backend local.`);
const client = new ConvexHttpClient(backend);
const origin = process.env.GESTES_ORIGIN ?? 'http://localhost:5173';
const accountsFile = `${root}scripts/demo-mondiale.accounts.json`;

/** Une démo neuve : chaque profil part du même état. */
function freshDemo() {
  execFileSync(
    'node',
    ['scripts/demo-mondiale.mjs', '--pile-mixte', '--deux-camions', '--passagers'],
    {
      cwd: root,
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
  return JSON.parse(readFileSync(accountsFile, 'utf8'));
}

/** Attend que le serveur dise ce que le geste promet. */
async function serverSays(seat, what, check) {
  const deadline = Date.now() + 8000;
  for (;;) {
    const view = await client.query(api.view.playerView, seat);
    const said = check(view);
    if (said) return said;
    if (Date.now() > deadline) assert.fail(`serveur : ${what}`);
    await new Promise((done) => setTimeout(done, 300));
  }
}

async function runProfile(profile) {
  const phone = profile === 'telephone';
  const accounts = freshDemo();
  // La démo vient de connecter ses comptes : une tentative toutes les trois secondes.
  await new Promise((done) => setTimeout(done, 3500));
  const { token } = await client.action(api.auth.login, accounts.a);
  const seat = { token, seasonId: accounts.seasonId };
  const start = await client.query(api.view.playerView, seat);

  const browser = await chromium.launch({
    executablePath,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
  });
  try {
    const page = await browser.newPage(
      phone
        ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
        : { viewport: { width: 1440, height: 900 } },
    );
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // La session posée d'avance : la page de connexion n'admet qu'une tentative toutes les 3 s.
    await page.addInitScript((token) => {
      // Le geste « retour » quitte le plateau : `about:blank` refuse le stockage.
      try {
        localStorage.setItem('wws-session', token);
      } catch {
        // refusé : rien à poser
      }
    }, token);
    await page.goto(
      `${origin}/plateau?season=${accounts.seasonId}&heure=${encodeURIComponent(heure)}`,
    );
    await page.waitForFunction(() => globalThis.mapEngine, null, { timeout: 20000 });
    await boardEntered(page);
    await page.waitForTimeout(2500);

    const cdp = await page.context().newCDPSession(page);
    const touch = (type, points) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      });
    /** Un doigt (ou deux) par points CDP, comme le banc : de `from` à `to`, en `ms`. */
    const fingers = async (from, to, ms = 600) => {
      const steps = Math.max(2, Math.round(ms / 16));
      for (let k = 1; k <= steps; k++)
        await touch(
          'touchMove',
          from.map(([x, y], i) => [
            x + ((to[i][0] - x) * k) / steps,
            y + ((to[i][1] - y) * k) / steps,
          ]),
        );
    };
    /**
     * **Une main qui prend en `from` et lâche en `to`** : le bouton premier de la souris (le moteur
     * ne porte que de lui, quel que soit le réglage), ou un doigt. `hold` : l'appui tenu immobile
     * avant de bouger (un doigt sur la carte porte après un appui long, une souris détache une
     * pièce de son escouade).
     */
    const carry = async (from, to, { hold = 0, rise = true } = {}) => {
      if (phone) {
        await touch('touchStart', [from]);
        await page.waitForTimeout(hold);
        const lifted = rise ? [from[0], from[1] - 40] : from;
        await fingers([from], [lifted], 120);
        await fingers([lifted], [to]);
        await page.waitForTimeout(200);
        await touch('touchEnd', []);
        return;
      }
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.waitForTimeout(hold);
      if (rise) await page.mouse.move(from[0], from[1] - 40, { steps: 6 });
      await page.mouse.move(...to, { steps: 20 });
      await page.waitForTimeout(200);
      await page.mouse.up();
    };
    /**
     * **Au doigt, la main d'une seule troupe** : un doigt porte la pile entière, alors on lève la
     * pile d'un toucher, on ne garde coché dans la feuille que la première ligne dont le nom
     * commence par `label`, on rabaisse la feuille sur la pile, et l'appui long garde la main
     * (`carry`, `hand.ts`). La main lue dans la feuille doit tenir une troupe, pas une autre.
     */
    const soloHand = async (at, label) => {
      await touch('touchStart', [at]);
      await touch('touchEnd', []);
      const sheet = page.getByRole('dialog').first();
      await sheet.waitFor({ timeout: 5000 });
      const rows = page.getByRole('checkbox');
      const names = await rows.evaluateAll((all) => all.map((row) => row.textContent ?? ''));
      const keep = names.findIndex((name) => name.toLowerCase().startsWith(label));
      assert.ok(keep >= 0, `la feuille de la main n'a pas de ligne « ${label} » : ${names}`);
      for (let k = names.length - 1; k >= 0; k--) {
        if (k === keep) continue;
        await rows.nth(k).tap();
        await page.waitForTimeout(600);
      }
      const checked = await rows.evaluateAll((all) =>
        all
          .filter((row) => row.getAttribute('aria-checked') === 'true')
          .map((row) => row.textContent),
      );
      assert.equal(checked.length, 1, `la main tient ${checked.length} troupes, une attendue`);
      assert.ok(checked[0].toLowerCase().startsWith(label), `la main tient « ${checked[0]} »`);
      const grip = await sheet.boundingBox();
      assert.ok(grip, 'la feuille de la main est hors de l’écran');
      const top = [grip.x + grip.width / 2, grip.y + 6];
      await touch('touchStart', [top]);
      await fingers([top], [[top[0], top[1] + 400]], 300);
      await touch('touchEnd', []);
      await page.waitForTimeout(1500);
    };
    const tap = (locator) => (phone ? locator.tap() : locator.click());
    const centreOf = async (locator) => {
      const box = await locator.boundingBox();
      assert.ok(box, 'nœud hors de l’écran');
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    /** Cadre la carte sur un point, à `distance`, et laisse les figurines se dresser. */
    const frame = async (lonLat, distance) => {
      await page.evaluate(
        ([lonLat, d]) => {
          const engine = globalThis.mapEngine;
          const target = engine.frame.projectLonLat(lonLat, 0);
          const away = engine.camera.position.clone().sub(engine.controls.target).normalize();
          engine.controls.target.copy(target);
          engine.camera.position.copy(target).addScaledVector(away, d);
          engine.controls.update();
          engine.invalidate();
        },
        [lonLat, distance],
      );
      await page.waitForTimeout(2500);
    };
    /** Les points de la carte nue au-dessus d'une feuille basse, jusqu'à `bottom` : le canvas, ni
     *  mât, ni pièce, ni bandeau, ni fiche de cargaison. Le geste les cherche à l'écran plutôt que
     *  de les supposer sous un cadrage. */
    const bareSpots = (bottom) =>
      page.evaluate((bottom) => {
        const canvas = globalThis.mapEngine.renderer.domElement;
        const spots = [];
        for (const y of [300, 250, 350, 400, 450, 500, 200])
          for (const x of [195, 110, 280, 60, 330])
            if (y <= bottom && document.elementFromPoint(x, y) === canvas) spots.push([x, y]);
        return spots;
      }, bottom);
    /** Le point de l'écran où le moteur trouve cette maquette, et non une pièce devant. */
    const maquettePoint = (id) =>
      page.evaluate((id) => {
        const engine = globalThis.mapEngine;
        for (let y = innerHeight * 0.2; y < innerHeight * 0.75; y += 6)
          for (let x = innerWidth * 0.15; x < innerWidth * 0.85; x += 6)
            if (engine.maquetteAtPoint(x, y) === id) return [x, y];
        return null;
      }, id);
    /** Les pièces dessinées d'une pile, et où chacune tombe à l'écran (sur la carte, à nu). */
    const piecesOf = (pileId) =>
      page.evaluate((pileId) => {
        const engine = globalThis.mapEngine;
        const canvas = engine.renderer.domElement;
        const box = canvas.getBoundingClientRect();
        const entry = engine.standing.dressed.get(pileId);
        return (entry?.pieces.groups ?? []).map((group, k) => {
          const drawn = engine.standing.pieceOf(`${pileId}/${k}`)?.box;
          const at = drawn?.getCenter(drawn.min.clone()).project(engine.camera);
          const x = at && box.left + ((at.x + 1) / 2) * box.width;
          const y = at && box.top + ((1 - at.y) / 2) * box.height;
          const bare = at !== undefined && document.elementFromPoint(x, y) === canvas;
          return { role: group.role, aboard: group.aboard ?? 0, at: bare ? [x, y] : null };
        });
      }, pileId);
    /** La poignée du plateau personnel : au doigt, le bouton de l'étage des tuiles dit son état
     *  suivant (déplier, replier) ; à la souris `aria-expanded` dit s'il est déplié. */
    const boardHandle = () => page.getByRole('button', { name: /le plateau personnel$/ }).first();
    const boardOpen = async () =>
      phone
        ? !/^déplier/.test((await boardHandle().getAttribute('aria-label')) ?? '')
        : (await boardHandle().getAttribute('aria-expanded')) === 'true';
    /** Déplie ou replie le plateau, d'où qu'il parte (un lâcher le replie parfois de lui-même). */
    const board = async (open) => {
      for (let k = 0; k < 3 && (await boardOpen()) !== open; k++) {
        await tap(boardHandle());
        await page.waitForTimeout(700);
      }
      assert.equal(
        await boardOpen(),
        open,
        `écran : le plateau ne se ${open ? 'déplie' : 'replie'} pas`,
      );
    };
    const openBoard = () => board(true);
    const closeBoard = () => board(false);

    const gestures = [
      {
        // L'étage des tuiles n'existe que sous le seuil (#589) ; il se joue en tête, avant que
        // d'autres gestes n'aient touché au cran.
        name: 'l’étage des tuiles au téléphone',
        run: async () => {
          if (!phone) return;
          const stage = page.locator('[data-stage]');
          const step = () => stage.getAttribute('data-height');
          const until = async (read, wanted, message) => {
            const deadline = Date.now() + 5000;
            while ((await read()) !== wanted && Date.now() < deadline)
              await page.waitForTimeout(50);
            assert.equal(await read(), wanted, message);
          };
          const kept = () => page.evaluate(() => localStorage.getItem('wws-tiles-step'));
          // Au premier lancement l'étage est replié sur sa ligne de titre (#621), sans rien dans
          // l'adresse ni dans l'historique ; un toucher le relève au rang, et l'appareil s'en souvient.
          assert.equal(await step(), 'collapsed', 'écran : l’étage n’est pas replié au lancement');
          assert.ok(!new URL(page.url()).searchParams.has('windows'), 'écran : étage dans l’URL');
          assert.equal(await kept(), null, 'écran : un cran est retenu avant tout choix');
          await tap(boardHandle());
          await until(step, 'peek', 'écran : le toucher ne relève pas l’étage replié');
          assert.equal(await kept(), 'peek', 'écran : le cran rang n’est pas retenu');
          const tile = page.getByRole('button', { name: /^Quartier général — / }).first();
          assert.ok(await tile.isVisible(), 'écran : le rang ne montre pas ses tuiles');
          // Un lancer vers le bas le replie sur sa barre, et l'appareil s'en souvient.
          const box = await stage.boundingBox();
          const grip = [box.x + 60, box.y + 20];
          await touch('touchStart', [grip]);
          await fingers([grip], [[grip[0], grip[1] + 160]], 120);
          await touch('touchEnd', []);
          await until(step, 'collapsed', 'écran : un lancer vers le bas ne replie pas l’étage');
          assert.equal(await kept(), 'collapsed', 'écran : le cran replié n’est pas retenu');
          // Une feuille prend la place : l'étage se cache sans se fermer, et revient à sa fermeture.
          const layers = page.getByRole('button', { name: 'Calques de la carte' }).first();
          await tap(layers);
          await page
            .getByRole('dialog', { name: 'Calques de la carte' })
            .waitFor({ timeout: 5000 });
          await until(
            () => stage.evaluate((node) => getComputedStyle(node).visibility),
            'hidden',
            'écran : l’étage reste visible sous la feuille',
          );
          await tap(page.getByRole('button', { name: /^fermer$/i }).first());
          await page
            .getByRole('dialog', { name: 'Calques de la carte' })
            .waitFor({ state: 'detached', timeout: 5000 });
          await until(
            () => stage.evaluate((node) => getComputedStyle(node).visibility),
            'visible',
            'écran : l’étage ne revient pas à la fermeture',
          );
          assert.equal(await step(), 'collapsed', 'écran : l’étage a perdu son cran');
          // Un toucher sur la barre le rouvre au rang.
          await tap(boardHandle());
          await until(step, 'peek', 'écran : le toucher ne rouvre pas l’étage');
          assert.equal(await kept(), 'peek', 'écran : le cran rang n’est pas retenu');
          // Tirée à la poignée, la feuille monte jusqu'aux onglets (#590) : la moitié, puis le plein ;
          // un lancer vers le bas la redescend. Les onglets changent sans toucher à l'adresse.
          const pull = async (travel) => {
            const at = await stage.boundingBox();
            const from = [at.x + 60, at.y + 20];
            await touch('touchStart', [from]);
            await fingers([from], [[from[0], from[1] + travel]], 120);
            await touch('touchEnd', []);
            // Le ressort finit de poser la feuille : la prise suivante la mesure au repos.
            await page.waitForTimeout(700);
          };
          const tab = (name) => page.getByRole('tab', { name, exact: true });
          assert.equal(await tab('chantiers').count(), 0, 'écran : des onglets au rang');
          await pull(-160);
          await until(step, 'half', 'écran : tirer vers le haut ne monte pas à la moitié');
          assert.equal(
            await tab('chantiers').getAttribute('aria-selected'),
            'true',
            'écran : « chantiers » n’est pas l’onglet d’abord',
          );
          await tap(tab('stocks'));
          await page
            .getByText(/^\/ \d/)
            .first()
            .waitFor({ timeout: 5000 });
          assert.equal(await tab('stocks').getAttribute('aria-selected'), 'true', 'écran : onglet');
          await pull(-160);
          await until(step, 'full', 'écran : la feuille ne monte pas au plein');
          assert.equal(
            await tab('stocks').getAttribute('aria-selected'),
            'true',
            'écran : le plein a perdu l’onglet',
          );
          assert.ok(!new URL(page.url()).searchParams.has('windows'), 'écran : onglet dans l’URL');
          await pull(260);
          await until(
            step,
            'half',
            'écran : un lancer vers le bas ne redescend pas au cran moitié',
          );
          await pull(260);
          await until(step, 'peek', 'écran : la feuille ne revient pas au rang');
          assert.equal(await tab('chantiers').count(), 0, 'écran : des onglets au rang, après');
          assert.equal(await kept(), 'peek', 'écran : le cran rang n’est plus retenu');
        },
      },
      {
        name: 'ouvrir et fermer chaque surface',
        run: async () => {
          const link = (name) => page.getByRole('link', { name }).first();
          const button = (name) => page.getByRole('button', { name }).first();
          const menu = () => tap(button(/ouvrir le menu des surfaces/));
          // [ce qu'on ouvre, ce qui l'ouvre, la fenêtre qui doit monter (`data-surface`)]
          const surfaces = phone
            ? [
                ['journal', () => menu().then(() => tap(link(/^journal/i))), 'journal'],
                ['presse', () => menu().then(() => tap(link(/^presse/i))), 'press'],
                ['télégraphe', () => menu().then(() => tap(link(/^télégraphe/i))), 'telegraph'],
                ['abaque', () => menu().then(() => tap(link(/^abaque/i))), 'gunnery'],
                ['recherche', () => menu().then(() => tap(link(/^recherche/i))), 'research'],
                ['nation', () => menu().then(() => tap(link(/^nation/i))), 'nation'],
                [
                  'réglages',
                  () =>
                    tap(button(/^France$/)).then(() =>
                      tap(page.getByText('Réglages', { exact: true })),
                    ),
                  'settings',
                ],
              ]
            : [
                ['journal', () => link(/^Journal d’événements/).click(), 'journal-dock'],
                ['presse', () => link(/^Presse/).click(), 'press'],
                ['télégraphe', () => link(/^Télégraphe/).click(), 'telegraph'],
                ['abaque', () => link(/^Abaque de tir/).click(), 'gunnery'],
                ['recherche', () => button(/^recherche$/).click(), 'research'],
                ['nation', () => link(/fiche de nation/).click(), 'nation'],
                ['réglages', () => link(/^Réglages( · bulletin non lu)?$/).click(), 'settings'],
              ];
          const missed = [];
          for (const [what, open, surface] of surfaces) {
            /** Au téléphone la recherche est la feuille basse du Centre, non une fenêtre (#587). */
            const window =
              phone && surface === 'research'
                ? page.getByRole('dialog', { name: /^(Centre de r|R)echerche/ })
                : page.locator(`[data-surface="${surface}"]`);
            await open();
            if (
              !(await window.waitFor({ timeout: 5000 }).then(
                () => true,
                () => false,
              ))
            ) {
              missed.push(`${what} ne s’ouvre pas`);
              continue;
            }
            const close = button(/^fermer$/i);
            if (phone && (await close.isVisible().catch(() => false))) await close.tap();
            else await page.keyboard.press('Escape');
            if (
              !(await window.waitFor({ state: 'detached', timeout: 5000 }).then(
                () => true,
                () => false,
              ))
            )
              missed.push(`${what} ne se ferme pas`);
          }
          assert.deepEqual(missed, [], `écran : ${missed.join(', ')}`);
        },
      },
      {
        name: 'défiler le plateau personnel',
        run: async () => {
          await closeBoard();
          // Au doigt : replié → rang → replié, le bouton disant chaque fois la suite.
          if (phone)
            for (const next of [/^replier/, /^déplier/]) {
              await tap(boardHandle());
              await page.waitForTimeout(700);
              const said = await boardHandle().getAttribute('aria-label');
              assert.match(said ?? '', next, `écran : la poignée dit « ${said} »`);
            }
          await openBoard();
          // Déplié, la rangée des tuiles défile : du doigt au téléphone, par sa flèche au bureau.
          const tile = page.getByRole('button', { name: /^Quartier général — / }).first();
          const scrolled = () =>
            tile.evaluate((node) => {
              for (let at = node.parentElement; at; at = at.parentElement)
                if (at.scrollWidth > at.clientWidth + 4) return at.scrollLeft;
              return null;
            });
          // La bulle des premiers pas amène sa tuile en vue : on mesure une fois le rang posé.
          await page.waitForTimeout(700);
          const before = await scrolled();
          assert.notEqual(before, null, 'écran : la rangée des tuiles ne déborde pas');
          if (phone) {
            // Au milieu de l'écran, vers le début si le rang est déjà défilé, sinon vers la fin.
            const y = (await centreOf(tile))[1];
            const [from, to] = before > 0 ? [100, 300] : [300, 100];
            await touch('touchStart', [[from, y]]);
            await fingers([[from, y]], [[to, y]], 300);
            await touch('touchEnd', []);
          } else
            await page
              .getByRole('button', { name: /^suivantes$/ })
              .first()
              .click();
          await page.waitForTimeout(900);
          assert.notEqual(await scrolled(), before, 'écran : la rangée des tuiles n’a pas défilé');
          await closeBoard();
        },
      },
      {
        name: 'poser une tuile',
        run: async () => {
          // La caserne, portée du plateau sur la Beauce, en terre à soi.
          const spot = [1.9, 47.9];
          await frame(spot, 4);
          await openBoard();
          const tile = page.getByRole('button', { name: /^Caserne — / }).first();
          await tile.scrollIntoViewIfNeeded();
          const from = await centreOf(tile);
          const to = await page.evaluate((spot) => globalThis.mapEngine.screenOf(spot), spot);
          await carry(from, [to.x, to.y]);
          await serverSays(seat, 'une caserne est en chantier', (view) =>
            [view.me.construction, ...view.me.constructionQueue].some(
              (site) => site?.key === 'barracks' && site.level === 1,
            ),
          );
          // L'écran : sa maquette en chantier se dresse sur la carte.
          await page
            .waitForFunction(
              () =>
                [...globalThis.mapEngine.maquettes.byId.keys()].some((id) =>
                  id.startsWith('building-barracks'),
                ),
              null,
              { timeout: 5000 },
            )
            .catch(() => assert.fail('écran : aucune maquette de caserne sur la carte'));
          await closeBoard();
        },
      },
      {
        name: 'élever un bâtiment par glisser',
        run: async () => {
          const hq = start.me.buildings.find((building) => building.key === 'hq');
          const id = `building-hq@${hq.point[0]},${hq.point[1]}`;
          await frame(hq.point, phone ? 4 : 3);
          await openBoard();
          const tile = page
            .getByRole('button', { name: /^Quartier général — niv\. 1 → 2/ })
            .first();
          await tile.scrollIntoViewIfNeeded();
          const from = await centreOf(tile);
          const to = await maquettePoint(id);
          assert.ok(to, `${id} n'est pas dessinée à l'écran`);
          await carry(from, to);
          await serverSays(seat, 'le QG s’élève au niveau 2', (view) =>
            [view.me.construction, ...view.me.constructionQueue].some(
              (site) => site?.key === 'hq' && site.level === 2,
            ),
          );
          // L'écran : l'avis de l'élévation, celui que le lâcher a obtenu du serveur.
          await page
            .getByText('Quartier général : niveau 2 en file')
            .first()
            .waitFor({ timeout: 5000 })
            .catch(() => assert.fail('écran : aucun avis « Quartier général : niveau 2 en file »'));
          await closeBoard();
        },
      },
      {
        // Au bureau le clic pose ; sous le seuil, le toucher vise et « Envoyer » ordonne (#586).
        name: 'viser au téléphone, puis annuler',
        run: async () => {
          if (!phone) return;
          const pileId = 'stack-point:3.4,47.6';
          const truck = start.me.troops.find(
            (troop) => troop.stationedAt.kind === 'point' && troop.stationedAt.lonLat[0] === 3.4,
          );
          await frame([3.4, 47.6], 3);
          const [piece] = await piecesOf(pileId);
          assert.ok(piece?.at, `${pileId} n'est pas dessinée à nu`);
          await touch('touchStart', [piece.at]);
          await touch('touchEnd', []);
          const hand = page.getByRole('dialog', { name: /en main/ });
          await hand.waitFor({ timeout: 5000 });
          // Un point de la carte nue, au-dessus de la feuille : ni mât, ni pièce, ni bandeau.
          const [bare] = await bareSpots(500);
          assert.ok(bare, 'aucun point de carte nue sous le doigt');
          await page.touchscreen.tap(...bare);
          const label = page.locator('[data-label-id="gate-aim"]');
          await label
            .waitFor({ state: 'attached', timeout: 5000 })
            .catch(() => assert.fail('écran : le toucher sur la carte nue n’inscrit aucune visée'));
          const send = page.getByRole('button', { name: 'Envoyer' });
          await send.waitFor({ timeout: 5000 });
          assert.equal(
            await page.getByRole('dialog').count(),
            1,
            'écran : la visée ouvre une fiche du sol',
          );
          assert.ok(await hand.isVisible(), 'écran : la fiche de la main a disparu');
          const seen = await client.query(api.view.playerView, seat);
          assert.ok(
            !seen.movements.some((movement) => JSON.stringify(movement).includes(truck.id)),
            'serveur : la visée a envoyé la colonne',
          );
          // Un double toucher n'envoie rien non plus.
          await page.touchscreen.tap(...bare);
          await page.touchscreen.tap(...bare);
          await page.waitForTimeout(800);
          assert.ok(
            !(await client.query(api.view.playerView, seat)).movements.some((movement) =>
              JSON.stringify(movement).includes(truck.id),
            ),
            'serveur : un double toucher a envoyé la colonne',
          );
          await page.getByRole('button', { name: 'Annuler' }).tap();
          await label
            .waitFor({ state: 'detached', timeout: 5000 })
            .catch(() => assert.fail('écran : « Annuler » laisse l’étiquette'));
          assert.ok(await hand.isVisible(), 'écran : « Annuler » a lâché la pièce');
          assert.equal(await send.count(), 0, 'écran : « Envoyer » reste offert sans visée');
          await page
            .getByRole('button', { name: /^fermer$/i })
            .first()
            .tap();
          await hand.waitFor({ state: 'detached', timeout: 5000 });
        },
      },
      {
        name: 'lever une pile et la poser (marche)',
        run: async () => {
          // Le camion vide de `--passagers`, seul sur son point.
          const pileId = 'stack-point:3.4,47.6';
          const truck = start.me.troops.find(
            (troop) => troop.stationedAt.kind === 'point' && troop.stationedAt.lonLat[0] === 3.4,
          );
          await frame([3.4, 47.6], 3);
          const [piece] = await piecesOf(pileId);
          assert.ok(piece?.at, `${pileId} n'est pas dessinée à nu`);
          await carry(piece.at, [piece.at[0] - 260, piece.at[1] + 120], { hold: phone ? 500 : 0 });
          // Sous le seuil, le lâcher vise : « Envoyer » donne l'ordre (#586).
          if (phone) await page.getByRole('button', { name: 'Envoyer' }).tap();
          await serverSays(seat, 'le camion est en marche', (view) =>
            view.movements.some((movement) => JSON.stringify(movement).includes(truck.id)),
          );
          // L'écran : la pile a quitté son point.
          await page.waitForTimeout(1000);
          assert.equal(
            await page.evaluate((id) => globalThis.mapEngine.standing.dressed.has(id), pileId),
            false,
            `écran : ${pileId} est encore debout à son point`,
          );
        },
      },
      {
        name: 'embarquer',
        run: async () => {
          // La pile mixte : un fantassin détaché de son escouade, lâché sur le camion.
          const pileId = 'stack-point:1,47.3';
          await frame([1, 47.3], 3);
          const pieces = await piecesOf(pileId);
          const rider = pieces.find((one) => one.role === 'infantry' && one.at);
          const truck = pieces.find((one) => one.role === 'landTransport' && one.at);
          assert.ok(rider && truck, `${pileId} : fantassin ou camion caché`);
          if (phone) await soloHand(rider.at, 'infanterie');
          await carry(rider.at, truck.at, { hold: 650 });
          const truckId = start.me.troops.find(
            (troop) =>
              troop.role === 'landTransport' &&
              troop.stationedAt.kind === 'point' &&
              troop.stationedAt.lonLat[0] === 1,
          ).id;
          await serverSays(seat, 'un fantassin est à bord du camion', (view) =>
            view.me.troops.some((troop) => troop.carriedBy === truckId),
          );
          // L'écran : le camion de la pile porte un passager.
          await page.waitForTimeout(1500);
          const after = await piecesOf(pileId);
          assert.ok(
            after.some((one) => one.role === 'landTransport' && one.aboard > 0),
            'écran : le camion de la pile ne dit aucun passager',
          );
        },
      },
      {
        name: 'embarquer une troupe que le camion refuse',
        run: async () => {
          // Le chasseur de la même pile, lâché sur son camion : l'aperçu refuse, rien ne part.
          const pileId = 'stack-point:1,47.3';
          await frame([1, 47.3], 3);
          const pieces = await piecesOf(pileId);
          const fighter = pieces.find((one) => one.role === 'fighter' && one.at);
          const truck = pieces.find((one) => one.role === 'landTransport' && one.at);
          assert.ok(fighter && truck, `${pileId} : chasseur ou camion caché`);
          if (phone) await soloHand(fighter.at, 'chasseur');
          await carry(fighter.at, truck.at, { hold: 650 });
          await page.waitForTimeout(2000);
          const view = await client.query(api.view.playerView, seat);
          assert.ok(
            !view.me.troops.some((troop) => troop.role === 'fighter' && troop.carriedBy),
            'serveur : le chasseur est à bord',
          );
          // L'écran : la main est retombée, aucun avis ne la garde.
          assert.equal(
            await page.getByText(/en main ·/i).count(),
            0,
            'écran : la main du chasseur est encore tenue',
          );
        },
      },
      {
        name: 'charger un camion',
        run: async () => {
          // Le camion vide de `--deux-camions`, au QG : du charbon du bac, lâché sur son étiquette.
          const truck = start.me.troops.find(
            (troop) =>
              troop.role === 'landTransport' &&
              troop.stationedAt.kind === 'building' &&
              !troop.load,
          );
          const hq = start.me.buildings.find((building) => building.key === 'hq');
          await frame(hq.point, 6);
          const bin = page.locator('[data-bin="coal"]').filter({ visible: true }).first();
          const from = await centreOf(bin);
          // La main prise, toutes les étiquettes de transport se montrent : on vise celle du camion.
          const tagAt = () => centreOf(page.locator(`[data-carrier-id="${truck.id}"]`));
          if (phone) {
            await touch('touchStart', [from]);
            await fingers([from], [[from[0], from[1] - 80]], 200);
            await page.waitForTimeout(300);
            const to = await tagAt();
            await fingers([[from[0], from[1] - 80]], [to]);
            await page.waitForTimeout(300);
            await touch('touchEnd', []);
          } else {
            await page.mouse.move(...from);
            await page.mouse.down();
            await page.mouse.move(from[0], from[1] - 80, { steps: 6 });
            await page.waitForTimeout(300);
            await page.mouse.move(...(await tagAt()), { steps: 15 });
            await page.waitForTimeout(300);
            await page.mouse.up();
          }
          await serverSays(seat, 'le camion porte du charbon', (view) =>
            view.me.troops.some((troop) => troop.id === truck.id && (troop.load?.coal ?? 0) > 0),
          );
          // L'écran : l'étiquette du camion porte le signe de sa charge (▣). Tout transport a son signe,
          // depuis la feuille de route (#551) : c'est la marque de la charge qui dit la charge.
          await page
            .locator(`[data-carrier-id="${truck.id}"] .cargo-tag-sign .cargo-tag-mark`, {
              hasText: '▣',
            })
            .waitFor({ state: 'attached', timeout: 5000 })
            .catch(() => assert.fail('écran : l’étiquette du camion ne dit pas sa charge'));
        },
      },
      {
        name: 'lancer une tournée depuis la feuille de route',
        run: async () => {
          // Le camion chargé du geste précédent : son étiquette ouvre sa feuille (#551).
          const truck = (await client.query(api.view.playerView, seat)).me.troops.find(
            (troop) =>
              troop.role === 'landTransport' &&
              troop.stationedAt.kind === 'building' &&
              (troop.load?.coal ?? 0) > 0,
          );
          assert.ok(truck, 'le camion chargé de charbon manque');
          await page
            .locator(`[data-carrier-id="${truck.id}"] .cargo-tag-sign--opens`)
            .dispatchEvent('click');
          await page
            .locator('[data-tour-sheet], [role="dialog"][aria-label*="Feuille de route"]')
            .first()
            .waitFor({ timeout: 5000 })
            .catch(() => assert.fail('écran : la feuille de route ne s’ouvre pas'));
          // Une feuille vide propose ; rien ne part sans « lancer ».
          await page.getByRole('button', { name: 'proposer' }).click();
          await page.waitForTimeout(500);
          assert.ok(
            (await page.locator('[data-stop]').count()) > 0,
            'écran : « proposer » ne pose aucun arrêt',
          );
          assert.equal(
            (await client.query(api.view.playerView, seat)).me.troops.find(
              (one) => one.id === truck.id,
            ).tour,
            undefined,
            'serveur : la tournée est partie sans « lancer »',
          );
          await page.getByRole('button', { name: 'lancer la tournée' }).click();
          await serverSays(seat, 'le camion est en tournée', (view) =>
            view.me.troops.some((one) => one.id === truck.id && one.tour !== undefined),
          );
          // L'écran : la feuille se referme sur le lancement.
          await page
            .locator('[data-tour-sheet]')
            .waitFor({ state: 'detached', timeout: 5000 })
            .catch(() => assert.fail('écran : la feuille reste ouverte après « lancer »'));
        },
      },
      {
        // Au bureau rien ne change : la feuille basse n'existe que sous le seuil (#584).
        name: 'fermer une feuille au téléphone',
        run: async () => {
          if (!phone) return;
          await closeBoard();
          const depth = () => page.evaluate(() => history.state?.__TSR_index);
          /** Attend que `read` rende ce qu'on dit : pas de pause fixe, l'état fait foi. */
          const until = async (read, wanted, message) => {
            const deadline = Date.now() + 5000;
            while ((await read()) !== wanted && Date.now() < deadline)
              await page.waitForTimeout(50);
            assert.equal(await read(), wanted, message);
          };
          const sheets = () => sheet(/./).count();
          const sheet = (name) => page.getByRole('dialog', { name });
          const gone = (name) =>
            sheet(name)
              .waitFor({ state: 'detached', timeout: 5000 })
              .catch(() => assert.fail(`écran : la feuille « ${name} » reste ouverte`));
          const layers = () => page.getByRole('button', { name: 'Calques de la carte' }).first();
          const todo = async () => {
            await tap(page.getByRole('button', { name: /ouvrir le menu des surfaces/ }).first());
            await tap(page.getByRole('button', { name: /^à faire/i }).first());
            await sheet('À faire').waitFor({ timeout: 5000 });
          };
          const base = await depth();

          // Une feuille ouverte : une seule entrée, que Retour retire en la fermant.
          await tap(layers());
          await sheet('Calques de la carte').waitFor({ timeout: 5000 });
          assert.equal(await depth(), base + 1, 'écran : une feuille pose plus d’une entrée');
          await page.goBack();
          await gone('Calques de la carte');
          assert.equal(await depth(), base, 'écran : Retour ne rend pas l’entrée');

          // Le bouton rend l'entrée aussi : Retour suivant ne retombe pas sur une feuille fermée.
          await tap(layers());
          await sheet('Calques de la carte').waitFor({ timeout: 5000 });
          await tap(page.getByRole('button', { name: /^fermer$/i }).first());
          await gone('Calques de la carte');
          assert.equal(await depth(), base, 'écran : « fermer » laisse une entrée');

          // Une feuille qui en remplace une autre ne pose rien de plus.
          await todo();
          assert.equal(await depth(), base + 1, 'écran : « à faire » pose plus d’une entrée');
          await layers().dispatchEvent('click');
          await sheet('Calques de la carte').waitFor({ timeout: 5000 });
          await gone('À faire');
          assert.equal(await depth(), base + 1, 'écran : un remplacement a poussé ou dépilé');
          await page.goBack();
          await gone('Calques de la carte');
          assert.equal(await depth(), base, 'écran : Retour après un remplacement');

          // La carte nue ferme la surface, seulement. Les gestes d'avant ont déplacé la scène : on la
          // recadre en tête (le golfe de Gascogne, où le toucher ne trouve pas de sol à ouvrir) et
          // le point se cherche à l'écran, à découvert de la colonne, des masts et des pièces.
          await frame([-6.5, 46], 3);
          const [spot] = await bareSpots(380);
          assert.ok(spot, 'aucun point de mer nue');
          await todo();
          await page.touchscreen.tap(...spot);
          await gone('À faire');
          await until(depth, base, 'écran : la carte nue laisse une entrée');
          await until(sheets, 0, 'écran : la carte nue a ouvert une feuille');

          // Sans surface, le sol touché ouvre sa fiche (adresse comprise) ; le toucher suivant la
          // ferme et l'adresse la perd, puis Retour la ferme aussi.
          const ground = () => page.getByRole('dialog').first();
          const country = () => new URL(page.url()).searchParams.has('country');
          await frame([2.35, 47.5], 3);
          const [land] = await bareSpots(380);
          assert.ok(land, 'aucun point de terre nue');
          await page.touchscreen.tap(...land);
          await ground().waitFor({ timeout: 5000 });
          assert.ok(country(), 'écran : le sol touché n’est pas dans l’adresse');
          assert.equal(await depth(), base + 1, 'écran : la fiche du sol pose plus d’une entrée');
          await page.touchscreen.tap(...land);
          await ground().waitFor({ state: 'detached', timeout: 5000 });
          assert.ok(!country(), 'écran : fermer la fiche du sol laisse le pays dans l’adresse');
          assert.equal(await depth(), base, 'écran : la fiche du sol fermée laisse une entrée');
          await page.touchscreen.tap(...land);
          await ground().waitFor({ timeout: 5000 });
          await page.goBack();
          await ground().waitFor({ state: 'detached', timeout: 5000 });
          assert.ok(!country(), 'écran : Retour laisse le pays dans l’adresse');

          // Retoucher l'objet dont la feuille est ouverte la ferme (un point stratégique : le
          // camp et l'objectif suivent le même chemin, `sheetAfterTouch`, mais la démo n'a ni
          // l'un ni l'autre à portée).
          const point = start.strategicPoints[0];
          await frame(point.point, 4);
          // Le nœud du mât n'a pas de taille : c'est son pictogramme qui se touche.
          const mast = page.locator(`[data-label-id="strategic-${point.id}"] .label-pictogram`);
          await tap(mast);
          await until(sheets, 1, 'écran : le mât n’ouvre pas sa feuille');
          assert.equal(await depth(), base + 1, 'écran : la feuille du mât pose plus d’une entrée');
          await tap(mast);
          await until(sheets, 0, 'écran : retoucher le mât laisse sa feuille ouverte');
          await until(depth, base, 'écran : retoucher le mât laisse une entrée');

          // Sans feuille, Retour quitte le plateau comme avant.
          const here = page.url();
          await page.goBack();
          await page.waitForFunction((here) => location.href !== here, here, { timeout: 5000 });
          await page.goForward().catch(() => {});
        },
      },
      {
        // Sous une fiche de cible, la carte nue la ferme et ne lit pas le sol : celui-ci ne s'ouvre
        // que si rien n'est ouvert (décision 7, #588). Au bureau rien ne change.
        name: 'la carte nue ne lit le sol que si rien n’est ouvert',
        run: async () => {
          if (!phone) return;
          const until = async (read, wanted, message) => {
            const deadline = Date.now() + 5000;
            while ((await read()) !== wanted && Date.now() < deadline)
              await page.waitForTimeout(50);
            assert.equal(await read(), wanted, message);
          };
          const sheets = () => page.getByRole('dialog').count();
          const country = () => new URL(page.url()).searchParams.has('country');
          const point = start.strategicPoints[0];
          await frame(point.point, 4);
          await tap(page.locator(`[data-label-id="strategic-${point.id}"] .label-pictogram`));
          await until(sheets, 1, 'écran : le mât n’ouvre pas la fiche du point');
          await frame([2.35, 47.5], 3);
          const [land] = await bareSpots(380);
          assert.ok(land, 'aucun point de terre nue');
          await page.touchscreen.tap(...land);
          await until(sheets, 0, 'écran : la carte nue laisse la fiche du point ouverte');
          assert.ok(!country(), 'écran : la carte nue sous une fiche a lu le sol');
          // Rien d'ouvert : le même toucher lit le sol.
          await page.touchscreen.tap(...land);
          await until(sheets, 1, 'écran : la carte nue, rien d’ouvert, n’ouvre pas le sol');
          assert.ok(country(), 'écran : le sol touché n’est pas dans l’adresse');
          await page.goBack();
          await until(sheets, 0, 'écran : Retour laisse la fiche du sol');
        },
      },
      {
        // Le pincement zoome toujours, même quand les touchers choisissent des piles (#588).
        name: 'pincer pendant la sélection',
        run: async () => {
          if (!phone) return;
          const distance = () =>
            page.evaluate(() => {
              const { camera, controls } = globalThis.mapEngine;
              return camera.position.distanceTo(controls.target);
            });
          await frame([-6.5, 46], 6);
          const [spot] = await bareSpots(380);
          assert.ok(spot, 'aucun point de mer nue');
          // Un doigt tenu immobile sur la carte nue lance la sélection.
          await touch('touchStart', [spot]);
          await page.waitForTimeout(900);
          await touch('touchEnd', []);
          const bar = page.getByRole('toolbar', { name: 'Sélection' });
          await bar.waitFor({ timeout: 5000 });
          const before = await distance();
          const [x, y] = spot;
          await touch('touchStart', [
            [x - 15, y],
            [x + 15, y],
          ]);
          await fingers(
            [
              [x - 15, y],
              [x + 15, y],
            ],
            [
              [x - 90, y],
              [x + 90, y],
            ],
            400,
          );
          await touch('touchEnd', []);
          await page.waitForTimeout(800);
          assert.ok(
            Math.abs((await distance()) - before) > 0.1 * before,
            'écran : le pincement ne zoome pas pendant la sélection',
          );
          assert.ok(await bar.isVisible(), 'écran : le pincement a défait la sélection');
          await page.getByRole('button', { name: 'Terminer' }).tap();
          await bar.waitFor({ state: 'detached', timeout: 5000 });
        },
      },
      {
        // « Attaquer » part d'un toucher depuis la fiche, la pile nommée sur le bouton : ni visée ni
        // « Envoyer » (décision de Pierre, 19/11). Au bureau l'attaque reste à la rose.
        name: 'attaquer un objectif d’un toucher depuis sa fiche',
        run: async () => {
          if (!phone) return;
          const objective = start.objectives[0];
          assert.ok(objective, 'la démo n’a pas d’objectif');
          const before = (await client.query(api.view.playerView, seat)).movements.length;
          await frame(objective.point, 2);
          await page
            .locator(`[data-label-id="objective-${objective.id}"] .label-pictogram`)
            .dispatchEvent('click');
          const sheet = page.getByRole('dialog', { name: 'objectif neutre' });
          await sheet.waitFor({ timeout: 5000 });
          const strike = sheet.getByRole('button', { name: /^attaquer/i }).first();
          await strike.waitFor({ timeout: 5000 });
          assert.equal(
            await page.getByRole('button', { name: 'Envoyer' }).count(),
            0,
            'écran : la fiche de l’objectif passe par « Envoyer »',
          );
          await strike.tap();
          // Les gestes d'avant ont engagé les slots de la démo : le serveur peut répondre « tous
          // engagés ». L'une ou l'autre réponse prouve que l'ordre est parti du toucher, sans visée.
          const answered = async () =>
            (await client.query(api.view.playerView, seat)).movements.length > before ||
            (await page.getByText(/slots de mouvement tous engagés/i).count()) > 0;
          const deadline = Date.now() + 8000;
          while (!(await answered()) && Date.now() < deadline) await page.waitForTimeout(200);
          assert.ok(await answered(), 'serveur : le toucher sur « Attaquer » n’envoie rien');
          if ((await client.query(api.view.playerView, seat)).movements.length <= before) return;
          await sheet
            .waitFor({ state: 'detached', timeout: 5000 })
            .catch(() => assert.fail('écran : la fiche reste ouverte après l’envoi'));
        },
      },
      {
        // La fiche ouverte tient son objet : la carte déplacée jusqu'à le cacher, un jeton au bord
        // le rappelle, et le toucher le ramène au-dessus de la feuille (#591).
        name: 'rappeler l’objet de la fiche au bord',
        run: async () => {
          if (!phone) return;
          const objective = start.objectives[0];
          assert.ok(objective, 'la démo n’a pas d’objectif');
          await frame(objective.point, 2);
          const sheet = page.getByRole('dialog', { name: 'objectif neutre' });
          // Le geste d'avant peut laisser sa fiche ouverte : un second toucher la refermerait.
          if (!(await sheet.isVisible()))
            await page
              .locator(`[data-label-id="objective-${objective.id}"] .label-pictogram`)
              .dispatchEvent('click');
          await sheet.waitFor({ timeout: 5000 });
          await page.waitForTimeout(1500);
          const token = page.getByRole('button', { name: /Revenir à l.objet sélectionné/ });
          assert.equal(await token.isVisible(), false, 'écran : le jeton paraît objet en vue');
          await frame([objective.point[0] + 8, objective.point[1] + 5], 2);
          await token.waitFor({ timeout: 5000 }).catch(() => assert.fail('écran : pas de jeton'));
          const top = (await sheet.boundingBox()).y;
          const rim = await token.boundingBox();
          assert.ok(rim.y + rim.height <= top + 1, 'écran : le jeton passe sous la feuille');
          await token.tap();
          await page.waitForTimeout(2500);
          const back = await page.evaluate(
            (id) => globalThis.mapEngine.screenOfAnchor(`objective-${id}`, true),
            objective.id,
          );
          assert.ok(
            back && back.y < top && back.x > 0 && back.x < 390,
            `écran : l’objet est en ${back?.x},${back?.y}`,
          );
          assert.equal(await token.isVisible(), false, 'écran : le jeton reste objet ramené');
          await tap(page.getByRole('button', { name: /^fermer$/i }).first());
          await sheet.waitFor({ state: 'detached', timeout: 5000 });
        },
      },
      {
        // ‹ › de l'en-tête d'une fiche de pile : la pile voisine prend la place de la fiche, la caméra
        // y va, et Retour ferme au lieu de revenir à la précédente (#593). Au bureau rien ne change.
        name: 'passer à la pile suivante depuis sa fiche',
        run: async () => {
          if (!phone) return;
          const depth = () => page.evaluate(() => history.state?.__TSR_index);
          const target = () =>
            page.evaluate(() => {
              const { x, z } = globalThis.mapEngine.controls.target;
              return [x, z];
            });
          const sheet = page.getByRole('dialog').first();
          const named = async () => (await sheet.getAttribute('aria-label')) ?? '';
          const until = async (read, wanted, message) => {
            const deadline = Date.now() + 5000;
            while ((await read()) !== wanted && Date.now() < deadline)
              await page.waitForTimeout(50);
            assert.equal(await read(), wanted, message);
          };
          if (await sheet.isVisible())
            await tap(page.getByRole('button', { name: /^fermer$/i }).first());
          await sheet.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
          const base = await depth();
          // La pile mixte, laissée à son point par les gestes d'avant, se lève d'un toucher.
          await frame([1, 47.3], 3);
          const [piece] = (await piecesOf('stack-point:1,47.3')).filter((one) => one.at);
          assert.ok(piece, 'la pile mixte n’est pas dessinée à nu');
          await page.touchscreen.tap(...piece.at);
          await sheet.waitFor({ timeout: 5000 });
          const first = await named();
          const next = page.getByRole('button', { name: 'objet suivant' });
          await next.waitFor({ timeout: 5000 }).catch(() => assert.fail('écran : pas de ›'));
          const here = await target();
          await next.tap();
          const second = async () => ((await named()) === first ? '' : await named());
          const deadline = Date.now() + 5000;
          while ((await second()) === '' && Date.now() < deadline) await page.waitForTimeout(50);
          assert.notEqual(await named(), first, 'écran : › laisse la fiche de la même pile');
          await page.waitForTimeout(2500);
          assert.notDeepEqual(await target(), here, 'écran : la caméra n’est pas allée à la pile');
          assert.equal(await depth(), base + 1, 'écran : changer de pile a poussé une entrée');
          // ‹ revient à la première : le cycle est stable.
          await page.getByRole('button', { name: 'objet précédent' }).tap();
          await until(named, first, 'écran : ‹ ne revient pas à la pile d’avant');
          await page.getByRole('button', { name: 'objet suivant' }).tap();
          await page.waitForFunction(
            (first) =>
              document.querySelector('[role=dialog]')?.getAttribute('aria-label') !== first,
            first,
            { timeout: 5000 },
          );
          // Retour ferme la fiche : il ne rouvre pas la pile d'avant.
          await page.goBack();
          await sheet
            .waitFor({ state: 'detached', timeout: 5000 })
            .catch(() => assert.fail('écran : Retour laisse une fiche de pile ouverte'));
          assert.equal(await depth(), base, 'écran : Retour laisse une entrée');
        },
      },
      {
        // Un bâtiment touché ouvre sa fiche, la carte en vue ; au bureau le plateau personnel
        // reste ce qu'il est (#587).
        name: 'la fiche d’une caserne au téléphone',
        run: async () => {
          if (!phone) return;
          const until = async (read, wanted, message) => {
            const deadline = Date.now() + 5000;
            while ((await read()) !== wanted && Date.now() < deadline)
              await page.waitForTimeout(50);
            assert.equal(await read(), wanted, message);
          };
          // La démo n'a pas de caserne : la scène de `--niveaux` en pose une à la capitale. Elle est
          // IRRÉVERSIBLE (elle change la base) : ce geste reste le dernier de la liste, aucun
          // autre ne doit en dépendre ni le suivre.
          const rows = execFileSync(
            'npx',
            ['convex', 'data', 'players', '--limit', '200', '--format', 'jsonl'],
            {
              cwd: root,
              encoding: 'utf8',
            },
          )
            .split('\n')
            .filter((line) => line.startsWith('{'))
            .map((line) => JSON.parse(line));
          const mine = rows.find(
            (row) => row.seasonId === accounts.seasonId && row.nation === 'france',
          );
          execFileSync(
            'npx',
            ['convex', 'run', 'dev:levelsScene', JSON.stringify({ playerId: mine._id })],
            {
              cwd: root,
              stdio: 'ignore',
            },
          );
          const site = await serverSays(seat, 'une caserne à la capitale', (view) =>
            view.me.buildings.some((building) => building.key === 'barracks'),
          )
            .then(() => client.query(api.view.playerView, seat))
            .then((view) => view.me.buildings.find((building) => building.key === 'barracks'));
          // Un peu à l'ouest et au sud : la capitale tombe à droite, hors de la pile « En cours ».
          await frame([site.point[0] - 0.35, site.point[1] - 0.15], 2);
          const sheet = page.getByRole('dialog', { name: 'Caserne' });
          const step = () => sheet.getAttribute('data-height');
          // À la capitale la caserne et le QG partagent un point : leurs mâts forment un groupe, dont la
          // liste ouvre le bâtiment choisi.
          await page
            .getByRole('button', { name: /2 sites/i })
            .first()
            // Le jeton de bord d'un geste précédent peut couvrir l'étiquette selon l'azimut : on
            // ne dépend pas de ce cadrage.
            .dispatchEvent('click');
          await page
            .locator('.label-group-list-row', { hasText: /Caserne/ })
            .first()
            .tap();
          await sheet.waitFor({ timeout: 5000 });
          assert.equal(await step(), 'peek', 'écran : la fiche ne s’ouvre pas au rang');
          assert.equal(
            await page.getByRole('tab').count(),
            0,
            'écran : la fiche courte a des onglets',
          );
          // Toucher la ligne de titre la déroule : moitié, les onglets.
          await page.waitForTimeout(800); // la feuille finit de monter
          await sheet.getByRole('heading', { name: 'Caserne' }).tap();
          await until(step, 'half', 'écran : toucher le titre ne déroule pas la fiche');
          assert.ok(
            (await page.getByRole('tab').count()) > 0,
            'écran : la fiche déroulée n’a pas d’onglets',
          );
          const lower = async () => {
            const box = await sheet.boundingBox();
            const grip = [box.x + box.width / 2, box.y + 20];
            await touch('touchStart', [grip]);
            await fingers([grip], [[grip[0], grip[1] + 200]], 120);
            await touch('touchEnd', []);
          };
          await lower();
          await until(
            step,
            'peek',
            'écran : un lancer vers le bas ne redescend pas à la fiche courte',
          );
          await page.waitForTimeout(500);
          // Un lancer vers le bas la réduit à son en-tête, le site reste sélectionné.
          await lower();
          await until(step, 'collapsed', 'écran : un lancer vers le bas ne réduit pas la fiche');
          assert.ok(await sheet.isVisible(), 'écran : la fiche réduite a disparu');
          // La carte nue la ferme.
          await frame([-6.5, 46], 3);
          const [spot] = await bareSpots(380);
          assert.ok(spot, 'aucun point de mer nue');
          await page.touchscreen.tap(...spot);
          await sheet
            .waitFor({ state: 'detached', timeout: 5000 })
            .catch(() => assert.fail('écran : la carte nue ne ferme pas la fiche'));
        },
      },
    ];

    const results = [];
    for (const gesture of gestures) {
      if (only && !only.test(gesture.name)) continue;
      const began = Date.now();
      try {
        await gesture.run();
        results.push({ name: gesture.name, ok: true, ms: Date.now() - began });
      } catch (error) {
        const shot = `${out}/${profile}-${gesture.name.replace(/\W+/g, '-')}.png`;
        await page.screenshot({ path: shot }).catch(() => {});
        results.push({
          name: gesture.name,
          ok: false,
          ms: Date.now() - began,
          why: error.message,
          shot,
        });
      }
    }
    return { results, errors };
  } finally {
    await browser.close();
  }
}

let failed = 0;
for (const profile of profiles) {
  const began = Date.now();
  // Un profil qui tombe avant ses gestes compte comme un échec, et le suivant joue quand même.
  const { results, errors } = await runProfile(profile).catch((error) => ({
    results: [{ name: 'mise en place', ok: false, ms: Date.now() - began, why: error.message }],
    errors: [],
  }));
  console.log(`\n${profile} — ${((Date.now() - began) / 1000).toFixed(0)} s`);
  for (const r of results) {
    console.log(`  ${r.ok ? 'ok  ' : 'ÉCHEC'} ${r.name} (${(r.ms / 1000).toFixed(1)} s)`);
    if (!r.ok) console.log(`        ${r.why}${r.shot ? `\n        capture : ${r.shot}` : ''}`);
  }
  for (const message of errors) console.log(`  [pageerror] ${message}`);
  failed += results.filter((r) => !r.ok).length + errors.length;
}
process.exit(failed === 0 ? 0 : 1);
