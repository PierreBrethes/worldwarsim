/**
 * **Une capture du jeu en local**, connecté avec un compte de démo (`npm run demo:mondiale`).
 *
 *     PLAYWRIGHT_DIR=/chemin/vers/pw npm run capture -- <url> <sortie.png> \
 *       [--heure 2026-10-21T12:00Z] [--horloge 2026-11-04T13:00:00.250Z] [--compris ms] [--compte a|b] [--comptes fichier.json] [--largeur 390 --hauteur 844] [--densite 2] [--attendre ms] [--geste … ]
 *
 * `PLAYWRIGHT_DIR` : un dossier hors du dépôt où `npm i playwright-core@1.58` a été fait. L'URL
 * peut être un chemin (`/plateau`) pris sur http://localhost:5173 ; `{saison}` y devient
 * l'identifiant de la dernière démo, ce qui fait entrer le compte sur sa place
 * (`/plateau?season={saison}`). Les erreurs de console sortent sur stdout.
 *
 * `--geste` se répète et se joue dans l'ordre, après l'attente et avant la capture, pour voir un
 * état qu'il faut provoquer (le fantôme d'une pose) : `texte=Mine — charbon` clique le premier
 * élément qui porte ce texte, `clic=x,y` clique en un point, `toucher=x,y` (avec `--tactile`) tape du doigt, `clicdroit=x,y` et `clicmilieu=x,y` y cliquent du bouton droit ou du milieu (la rose des vents), `molette=x,y,dy` tourne la molette,
 * `domclic=sélecteur` clique un nœud du DOM sans le viser à la souris (une étiquette discrète),
 * `domsurvol=sélecteur` y mène la souris (une tuile du plateau qui se lève),
 * `survol=x,y` y mène la souris, `pause=ms` attend. `presser=x,y` enfonce le bouton en un point et
 * `lacher` le relâche : entre les deux, des `survol` font un glisser (une tuile du plateau personnel
 * portée sur la carte), et une capture prise avant `lacher` montre la main pleine. `touche=H` presse
 * une touche ; `tenir=Shift` l'enfonce et `relever=Shift` la relâche (Maj + glisser : le lasso).
 * `doigt=x,y` (avec `--tactile`) pose un doigt, puis le glisse à chaque `doigt` suivant, et
 * `lever` le relève : une tuile portée du doigt, capturée main pleine avant `lever`.
 * `sequence=ms` attend qu'une séquence de la carte joue (un ordre de joueur l'a lancée), puis `ms` de
 * plus, sans attente commune après : `photo=` prend alors l'instant (les feux d'une piste, #497).
 * `piste=portée,distance,pente°,azimut°[,côté]` cadre la piste de l'aérodrome de la démo, `portée` mètres
 * au-delà du bout des hangars (#497).
 * `cale=distance,pente°,azimut°[,dz]` cadre le bout de la cale du port de la démo (#501).
 * `calme` attend qu'aucune séquence ne joue plus.
 * `photo=chemin.png` prend une capture en cours de route, la dernière restant `<sortie.png>`.
 * `recharger` recharge la page dans le même navigateur, son stockage gardé, puis attend comme à
 * l'ouverture : un `lieu=` après lui recadre.
 * `porte=distance,pente°,azimut°[,dx,dz]` attend la planche d'un cargo (#479) puis cadre sa porte de
 * coupée ; `photoporte=chemin.png` la prend serrée autour d'elle, vite (la marche dure plus d'une minute).
 * `levee=distance,pente°,azimut°[,dx,dz]` attend la levée d'un mât de charge (#505) puis cadre son
 * bout ; `photolevee=chemin.png` prend un cliché serré autour du bout du mât à cet instant.
 * `groupe=<id de pile>/<k>;distance;pente;azimut` suit le k-ième groupe d'une pile (une escouade
 * loin de sa coque) à l'œil, l'id étant `stack-point:lon,lat`, jusqu'à la fin de la capture.
 * `ralenti=10` passe toutes les animations dix fois plus lentement, pour en voir le milieu.
 * `camera=x,z,distance,pente°,azimut°` pose l'œil (cible au plateau en x, z ; azimut 0 = regard
 * vers le nord), puis laisse la boucle faire : les bords du plateau, de près, de loin, penché.
 * `--compris ms` borne l'attente de la notice « Entrée en campagne » (8 s par défaut) : un état
 * qui part à l'ouverture (le rejeu d'absence, #439) se capture dès le chargement.
 * `--horloge` tient l'heure du jeu (`Date.now`) à cet instant ISO ; `horloge=ISO[,ms]` la déplace en
 * cours de route et capture `ms` après : le milieu d'un fondu d'une demi-seconde.
 * `--heure` tient le soleil à cet instant ISO (avec Z ; midi UTC sans l'option) : il s'ajoute à l'URL
 * et toute autre écriture est refusée. `lieu=@<id>[,distance[,pente°]]` cadre une pile
 * (`stack-point:lon,lat`) ou un bâtiment (`building-<clé>@lon,lat`) là où elle est dessinée, à 3 par
 * défaut, et attend ses figurines (`lieu=@<id>,distance,pente°,azimut°` : l'œil tourné, 0 = depuis
 * le sud) ; `lieu=@<nom>` lit un lieu de la démo (`places` de
 * `demo-mondiale.accounts.json` : `combat`, `camion`, `valette`, `paris`). `toucher=@<id>`,
 * `doigt=@<id>`, `clic=@<id>`… visent l'étiquette `[data-label-id]` de l'id, sinon son point.
 * `lieu=lon,lat,distance[,pente°]` vise un lieu de la carte au centre de l'écran, à cette distance,
 * et sous cette pente quand elle est donnée (0 = d'aplomb, regard vers le nord).
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromiumPath } from './chromium.mjs';
import { boardEntered } from './entree-plateau.mjs';
import { hourOf, splitSpot, spotOf } from './capture-cible.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? fallback : args[at + 1];
};
const flags = new Set([
  '--compte',
  '--comptes',
  '--largeur',
  '--hauteur',
  '--densite',
  '--attendre',
  '--geste',
  '--heure',
  '--horloge',
  '--compris',
]);
/** `--tactile` : un écran tactile, pour les gestes du doigt (`toucher=x,y`, la rose s'ouvre au toucher). */
const touch = args.includes('--tactile');
/** `--reduit` : le système demande moins de mouvement, le réglage « auto » de la carte passe en réduites. */
const reduced = args.includes('--reduit');
const gestures = args.flatMap((arg, k) => (args[k - 1] === '--geste' ? [arg] : []));
const positional = args.filter((arg, k) => !arg.startsWith('--') && !flags.has(args[k - 1]));
const [target, out] = positional;
if (!target || !out) {
  console.error(
    'usage : capture.mjs <url> <sortie.png> [--compte a|b] [--largeur N --hauteur N] [--attendre ms] [--compris ms]',
  );
  process.exit(2);
}

const dir = process.env.PLAYWRIGHT_DIR;
if (!dir)
  throw new Error('PLAYWRIGHT_DIR absent : dossier hors dépôt où `npm i playwright-core@1.58`');
const { chromium } = createRequire(`${dir}/`)('playwright-core');

/** `--comptes <fichier>` : le fichier des comptes d'un autre script (les bots de `bots:mondiale`). */
const accountsFile = option('comptes')
  ? resolve(option('comptes'))
  : fileURLToPath(new URL('./demo-mondiale.accounts.json', import.meta.url));
if (!existsSync(accountsFile))
  throw new Error('Pas de comptes de démo : lance `npm run demo:mondiale`.');
const accounts = JSON.parse(readFileSync(accountsFile, 'utf8'));
/** Le fichier des bots n'a pas de `places` : un lieu nommé y échoue par son nom, pas par un TypeError. */
accounts.places ??= {};
const account = accounts[option('compte', 'a')];
if (!account?.nickname) {
  const keys = Object.keys(accounts).filter((key) => accounts[key]?.nickname);
  throw new Error(`--compte : ${keys.join(', ')} (les comptes de ${accountsFile})`);
}

/** Une URL entière garde son origine : la capture d'avant se prend sur le serveur d'un clone. */
const origin = target.startsWith('http') ? new URL(target).origin : 'http://localhost:5173';
const heure = hourOf(option('heure'));
const base = (target.startsWith('/') ? origin + target : target).replace(
  '{saison}',
  accounts.seasonId,
);
/** Le soleil tenu à `heure` (`forcedInstant`, en dev) : sans elle, une capture sur deux tombe de nuit. */
const url = `${base}${base.includes('?') ? '&' : '?'}heure=${encodeURIComponent(heure)}`;
if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname))
  throw new Error(`Refus : ${url} n'est pas local.`);

const executablePath = chromiumPath();

const browser = await chromium.launch({
  executablePath,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
const page = await browser.newPage({
  viewport: { width: Number(option('largeur', 1440)), height: Number(option('hauteur', 900)) },
  hasTouch: touch,
  reducedMotion: reduced ? 'reduce' : 'no-preference',
  deviceScaleFactor: Number(option('densite', 1)),
});
page.on('console', (message) => {
  if (message.type() === 'error') console.log(`[console.error] ${message.text()}`);
});
page.on('pageerror', (error) => console.log(`[pageerror] ${error.message}`));

try {
  await page.goto(`${origin}/connexion`);
  await page.getByLabel('nom de guerre').fill(account.nickname);
  await page.getByLabel('mot de passe').fill(account.password);
  await page.getByRole('button', { name: 'entrer' }).click();
  await page.waitForURL('**/accueil', { timeout: 15000 });
  /** `--horloge ISO` tient `Date.now` à cet instant, les minuteries courant : l'heure d'un fil (un
   *  fondu d'une demi-seconde au départ, #433) se capture là où elle tombe. */
  const clock = option('horloge');
  if (clock !== undefined) await page.clock.setFixedTime(new Date(clock));
  await page.goto(url);
  // A board without a seat never enters: the capture then shows what it says instead.
  if (new URL(url).pathname === '/plateau') await boardEntered(page, 20_000).catch(() => {});
  /** La notice « Entrée en campagne » couvre le plateau d'une place neuve : on la tamponne. */
  const understood = page.getByRole('button', { name: /compris/i }).first();
  if (
    await understood.waitFor({ timeout: Math.max(1, Number(option('compris', 8000))) }).then(
      () => true,
      () => false,
    )
  ) {
    await understood.click();
  }
  await page.waitForTimeout(Number(option('attendre', 6000)));
  /** Le doigt de `doigt=` : où il est, et s'il touche. */
  let finger = null;
  /** Un cadrage qui n'a pas pris laisse la carte large : on le dit au lieu de la photographier. */
  const checkFramed = async (gesture, distance) => {
    const away = await page.evaluate(() => {
      const { camera, controls } = globalThis.mapEngine;
      return camera.position.distanceTo(controls.target);
    });
    if (Math.abs(away - distance) > 0.05 * distance + 0.01)
      throw new Error(
        `${gesture} : cadrage perdu, l'œil est à ${away.toFixed(2)} au lieu de ${distance}`,
      );
  };
  /** `@id` : où la pièce est à l'écran — son étiquette, sinon son point de la carte. */
  const screenPointOf = async (spec) => {
    const spot = spotOf(spec, accounts.places);
    const at = await page.evaluate(
      ([id, lonLat]) => {
        const node =
          id && globalThis.document.querySelector(`[data-label-id="${globalThis.CSS.escape(id)}"]`);
        const box = node?.getBoundingClientRect();
        return box
          ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
          : globalThis.mapEngine.screenOf(lonLat);
      },
      [spot.id, spot.lonLat],
    );
    if (!at) throw new Error(`${spec} : hors de l'écran`);
    return [at.x, at.y];
  };
  for (const gesture of gestures) {
    const [kind, value = ''] = gesture.split(/=(.*)/s);
    const aimed =
      value.startsWith('@') && !['lieu', 'texte', 'domclic', 'domsurvol'].includes(kind);
    const [x = 0, y = 0, dy = 0] = aimed
      ? await screenPointOf(value)
      : value.split(',').map(Number);
    if (kind === 'texte') await page.getByText(value).first().click();
    else if (kind === 'domclic') await page.locator(value).first().dispatchEvent('click');
    else if (kind === 'domsurvol') await page.locator(value).first().hover();
    else if (kind === 'molette') {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, dy);
    } else if (kind === 'survol') await page.mouse.move(x, y, { steps: 8 });
    else if (kind === 'clic') await page.mouse.click(x, y);
    else if (kind === 'toucher') await page.touchscreen.tap(x, y);
    else if (kind === 'clicdroit') await page.mouse.click(x, y, { button: 'right' });
    else if (kind === 'clicmilieu') await page.mouse.click(x, y, { button: 'middle' });
    else if (kind === 'presser') {
      await page.mouse.move(x, y);
      await page.mouse.down();
    } else if (kind === 'lacher') await page.mouse.up();
    else if (kind === 'touche') await page.keyboard.press(value);
    else if (kind === 'tenir') await page.keyboard.down(value);
    else if (kind === 'relever') await page.keyboard.up(value);
    else if (kind === 'doigt' || kind === 'lever') {
      finger ??= { cdp: await page.context().newCDPSession(page), down: false };
      const type = kind === 'lever' ? 'touchEnd' : finger.down ? 'touchMove' : 'touchStart';
      const steps = type === 'touchMove' ? 8 : 1;
      for (let k = 1; k <= steps; k++) {
        const at = {
          x: finger.x + ((x - finger.x) * k) / steps,
          y: finger.y + ((y - finger.y) * k) / steps,
        };
        await finger.cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [type === 'touchStart' ? { x, y } : at],
        });
        await page.waitForTimeout(30);
      }
      Object.assign(finger, { down: type !== 'touchEnd', x, y });
    } else if (kind === 'photoporte') {
      // Un cliché serré autour de la porte de coupée : bien plus vite qu'une pleine page.
      const at = await page.evaluate(() => {
        const engine = globalThis.mapEngine;
        const plank = [...engine.gangplanks.laid.values()][0];
        if (!plank) return null;
        const w = engine.renderer.domElement.getBoundingClientRect();
        const p = plank.door.clone().project(engine.camera);
        return [((p.x + 1) / 2) * w.width, ((1 - p.y) / 2) * w.height];
      });
      const vp = page.viewportSize();
      const [cw, ch] = [Math.min(560, vp.width), Math.min(360, vp.height)];
      const [cx, cy] = at ?? [vp.width / 2, vp.height / 2];
      const clip = {
        x: Math.max(0, Math.min(vp.width - cw, cx - cw / 2)),
        y: Math.max(0, Math.min(vp.height - ch, cy - ch / 2)),
        width: cw,
        height: ch,
      };
      await page.screenshot({ path: value, clip });
    } else if (kind === 'photolevee') {
      // Un cliché serré autour du bout du mât, là où il est à cet instant (#505).
      const at = await page.evaluate(() => {
        const engine = globalThis.mapEngine;
        const laid = [...engine.hoists.laid.values()][0];
        const tip = laid?.strokes(performance.now() - laid.since)[0]?.a;
        if (!tip) return null;
        const w = engine.renderer.domElement.getBoundingClientRect();
        const p = tip.clone().project(engine.camera);
        return [((p.x + 1) / 2) * w.width, ((1 - p.y) / 2) * w.height];
      });
      const vp = page.viewportSize();
      const [cw, ch] = [Math.min(760, vp.width), Math.min(560, vp.height)];
      const [cx, cy] = at ?? [vp.width / 2, vp.height / 2];
      const clip = {
        x: Math.max(0, Math.min(vp.width - cw, cx - cw / 2)),
        y: Math.max(0, Math.min(vp.height - ch, cy - ch / 2)),
        width: cw,
        height: ch,
      };
      await page.screenshot({ path: value, clip });
    } else if (kind === 'photo') await page.screenshot({ path: value });
    else if (kind === 'sequence') {
      // `sequence=ms` attend qu'une séquence de la carte joue (un ordre de joueur l'a lancée), puis
      // `ms` de plus : les feux de piste (#497) se prennent à mi-progression.
      await page.waitForFunction(() => globalThis.mapEngine.sequences.active, null, {
        polling: 'raf',
        timeout: 180000,
      });
      await page.waitForTimeout(x);
      continue;
    } else if (kind === 'calme') {
      // `calme` attend que plus aucune séquence ne joue, puis la carte s'établit : la fin du mouvement.
      await page.waitForFunction(() => !globalThis.mapEngine.sequences.active, null, {
        polling: 'raf',
        timeout: 180000,
      });
    } else if (kind === 'recharger') {
      await page.reload();
      await page.waitForTimeout(Number(option('attendre', 6000)));
    } else if (kind === 'pause') await page.waitForTimeout(x);
    else if (kind === 'porte') {
      // `porte=d,pente,azimut,dx,dz` : cadre la porte de coupée, quand la planche est posée.
      const [d = 0.45, p = 50, a = 0, dx = 0, dz = 0] = value.split(',').map(Number);
      const found = await page.evaluate(
        async ([d, p, a, dx, dz]) => {
          const engine = globalThis.mapEngine;
          for (let i = 0; i < 400; i++) {
            const plank = [...engine.gangplanks.laid.values()][0];
            if (plank) {
              const rad = Math.PI / 180;
              const [tx, tz] = [plank.door.x + dx, plank.door.z + dz];
              engine.controls.target.set(tx, 0.08, tz);
              engine.camera.position.set(
                tx + d * Math.sin(p * rad) * Math.sin(a * rad),
                0.08 + d * Math.cos(p * rad),
                tz + d * Math.sin(p * rad) * Math.cos(a * rad),
              );
              engine.invalidate();
              return [plank.door.x, plank.door.z];
            }
            await new Promise((r) => setTimeout(r, 100));
          }
          return null;
        },
        [d, p, a, dx, dz],
      );
      console.log('porte', found);
      await page.waitForTimeout(800);
    } else if (kind === 'levee') {
      // `levee=d,pente,azimut,dx,dz` : cadre le bout du mât à mi-levée, quand un mât lève (#505).
      const [d = 0.6, p = 50, a = 0, dx = 0, dz = 0] = value.split(',').map(Number);
      const found = await page.evaluate(
        async ([d, p, a, dx, dz]) => {
          const engine = globalThis.mapEngine;
          for (let i = 0; i < 1200; i++) {
            const laid = [...engine.hoists.laid.values()][0];
            // Where the first mast is three seconds into its lift: the lifts start once the
            // vehicles have driven down the mole.
            let from = 0;
            while (laid && from < 150000 && laid.strokes(from).length === 0) from += 250;
            const tip = laid?.strokes(from + 3000)[0]?.a;
            if (tip) {
              const rad = Math.PI / 180;
              const [tx, tz] = [tip.x + dx, tip.z + dz];
              engine.controls.target.set(tx, 0.08, tz);
              engine.camera.position.set(
                tx + d * Math.sin(p * rad) * Math.sin(a * rad),
                0.08 + d * Math.cos(p * rad),
                tz + d * Math.sin(p * rad) * Math.cos(a * rad),
              );
              engine.invalidate();
              return [tip.x, tip.z];
            }
            await new Promise((r) => setTimeout(r, 100));
          }
          return null;
        },
        [d, p, a, dx, dz],
      );
      console.log('levee', found);
    } else if (kind === 'camera') {
      // `mapEngine` n'est exposé qu'en dev (`WorldMap.tsx`).
      const [, , distance = 60, polar = 0, azimuth = 0] = value.split(',').map(Number);
      await page.evaluate(
        ([tx, tz, d, p, a]) => {
          const engine = globalThis.mapEngine;
          const rad = Math.PI / 180;
          // The game aims at the top of the sheet (`COUNTRY_THICKNESS`, `frame.ts`): aimed at 0, the
          // eye sinks by as much and the near plane cuts the sheet at the closest zoom.
          const table = 0.08;
          engine.controls.target.set(tx, table, tz);
          engine.camera.position.set(
            tx + d * Math.sin(p * rad) * Math.sin(a * rad),
            table + d * Math.cos(p * rad),
            tz + d * Math.sin(p * rad) * Math.cos(a * rad),
          );
          engine.invalidate();
        },
        [x, y, distance, polar, azimuth],
      );
      await page.waitForTimeout(1500);
    } else if (kind === 'piste') {
      // `piste=portée,distance,pente°,azimut°[,côté]` cadre la piste de l'aérodrome de la démo à `portée`
      // mètres du bout des hangars (#497) : les feux de bord, de près.
      const [reach = 40, distance = 1.5, pitch = 25, azimuth = 0, side = 0] = value
        .split(',')
        .map(Number);
      const id = accounts.places.aerodrome.id;
      const laid = await page.evaluate(
        ([reach, d, p, a, side, id]) => {
          const engine = globalThis.mapEngine;
          const site = engine.maquettes.siteOf(id);
          const at = site.toBoard(
            engine.frame
              .projectLonLat([0, 0])
              .clone()
              .set(36 - reach, 0, 87.4 + side),
          );
          const sky = [
            Math.sin((p * Math.PI) / 180) * Math.sin((a * Math.PI) / 180),
            Math.cos((p * Math.PI) / 180),
            Math.sin((p * Math.PI) / 180) * Math.cos((a * Math.PI) / 180),
          ];
          engine.controls.target.copy(at);
          engine.camera.position.set(at.x + sky[0] * d, at.y + sky[1] * d, at.z + sky[2] * d);
          engine.controls.update();
          engine.invalidate();
          // How the runway lies (#493): its length in metres (0: none drawn), the side its free end is on.
          const origin = site.toBoard(engine.frame.projectLonLat([0, 0]).clone().set(0, 0, 0));
          const free = site.toBoard(engine.frame.projectLonLat([0, 0]).clone().set(-1, 0, 0));
          return { runway: site.runway, freeEnd: [free.x - origin.x, free.z - origin.z] };
        },
        [reach, distance, pitch, azimuth, side, id],
      );
      console.log('piste', JSON.stringify(laid));
      await page.waitForTimeout(1500);
      continue;
    } else if (kind === 'cale') {
      // `cale=distance,pente°,azimut°[,dz]` cadre le bout de la cale du port de la démo, `dz` mètres plus
      // loin en mer : les gerbes d'un lancement (#501).
      const [distance = 0.5, pitch = 35, azimuth = 0, dz = 0] = value.split(',').map(Number);
      const id = accounts.places.port.id;
      await page.evaluate(
        ([d, p, a, dz, id]) => {
          const engine = globalThis.mapEngine;
          const at = engine.maquettes.siteOf(id).toBoard(
            engine.frame
              .projectLonLat([0, 0])
              .clone()
              .set(0, 0, 111 + dz), // 111 = MOLE.quay + SPLASH_PAST (105 + 6),
          );
          const sky = [
            Math.sin((p * Math.PI) / 180) * Math.sin((a * Math.PI) / 180),
            Math.cos((p * Math.PI) / 180),
            Math.sin((p * Math.PI) / 180) * Math.cos((a * Math.PI) / 180),
          ];
          engine.controls.target.copy(at);
          engine.camera.position.set(at.x + sky[0] * d, at.y + sky[1] * d, at.z + sky[2] * d);
          engine.controls.update();
          engine.invalidate();
        },
        [distance, pitch, azimuth, dz, id],
      );
      await page.waitForTimeout(1500);
      continue;
    } else if (kind === 'lieu') {
      // `lieu=@id[,distance[,pente[,azimut]]]` : là où la pièce est dessinée, à 3 par défaut.
      const aimedAt = value.startsWith('@') ? splitSpot(value) : null;
      const spot = aimedAt ? spotOf(aimedAt.spec, accounts.places) : null;
      const numbers = aimedAt ? aimedAt.rest : value.split(',').map(Number);
      const [lon, lat] = spot ? spot.lonLat : numbers.splice(0, 2);
      const [distance = spot ? 3 : 30, pitch = NaN, azimuth = 0] = numbers;
      const frameAt = () =>
        page.evaluate(
          ([lon, lat, d, p, a, id]) => {
            const engine = globalThis.mapEngine;
            // Aimed at the top of the sheet, as the game aims (`COUNTRY_THICKNESS`, `frame.ts`).
            let target = engine.frame.projectLonLat([lon, lat]);
            const table = target.y;
            if (id) {
              // La garnison se dessine au pied de sa maquette, pas au point de la carte.
              // A movement walks off its point: its head is aimed at, then its drawn pieces —
              // whose box is empty while it is its pin.
              const head = engine.arcs.headPositions.get(id);
              if (head) target = head.clone().setY(table);
              const box = [engine.standing.boxOf(id), engine.arcs.boxOf(id)].find(
                (found) => found && !found.isEmpty(),
              );
              const drawn = box ? box.getCenter(target.clone()) : engine.maquettes.drawnAt(id);
              if (drawn) target = drawn.clone().setY(table);
            }
            const away = engine.camera.position.clone().sub(engine.controls.target).normalize();
            if (!Number.isNaN(p))
              away.set(
                Math.sin((p * Math.PI) / 180) * Math.sin((a * Math.PI) / 180),
                Math.cos((p * Math.PI) / 180),
                Math.sin((p * Math.PI) / 180) * Math.cos((a * Math.PI) / 180),
              );
            engine.controls.target.copy(target);
            engine.camera.position.copy(target).addScaledVector(away, d);
            engine.controls.update();
            engine.invalidate();
          },
          [lon, lat, distance, pitch, azimuth, spot?.id ?? null],
        );
      await frameAt();
      await page.waitForTimeout(2500);
      if (spot?.id) {
        // Les figurines ne se chargent qu'une fois près : on attend la pièce, puis on la recadre.
        const stood = await page
          .waitForFunction(
            (id) => {
              const E = globalThis.mapEngine;
              return (
                E.standing.boxOf(id) !== null ||
                E.arcs.boxOf(id)?.isEmpty() === false ||
                E.maquettes.drawnAt(id) !== null
              );
            },
            spot.id,
            { timeout: 10000 },
          )
          .then(
            () => true,
            () => false,
          );
        if (!stood) console.log(`[lieu] ${spot.id} n'est pas dessinée : cadrée sur son point`);
        else {
          await frameAt();
          await page.waitForTimeout(1000);
        }
      }
      await checkFramed(gesture, distance);
    } else if (kind === 'groupe') {
      // `groupe=<id de pile>/<k>;distance;pente;azimut` : le k-ième groupe d'une pile, là où il est
      // dessiné (une escouade loin de sa coque, #509) ; suivi à chaque image jusqu'au prochain cadrage.
      const [id, distance, pitch = 40, azimuth = 0] = value.split(';');
      await page.evaluate(
        ([id, d, p, a]) => {
          const engine = globalThis.mapEngine;
          const follow = () => {
            const place = engine.standing.placeOf(id);
            if (place === null) return;
            const target = place.at.clone();
            const away = {
              x: Math.sin((p * Math.PI) / 180) * Math.sin((a * Math.PI) / 180),
              y: Math.cos((p * Math.PI) / 180),
              z: Math.sin((p * Math.PI) / 180) * Math.cos((a * Math.PI) / 180),
            };
            engine.controls.target.copy(target);
            engine.camera.position.set(
              target.x + away.x * d,
              target.y + away.y * d,
              target.z + away.z * d,
            );
            engine.controls.update();
            engine.invalidate();
          };
          follow();
          globalThis.__groupFollow = setInterval(follow, 100);
        },
        [id, Number(distance), Number(pitch), Number(azimuth)],
      );
      await page.waitForTimeout(500);
    } else if (kind === 'horloge') {
      // L'heure du jeu passe là, la carte redessine, et la capture tombe `ms` après, sans l'attente
      // commune : le milieu d'un fondu d'une demi-seconde (#433).
      const [at, ms = '0'] = value.split(',');
      await page.clock.setFixedTime(new Date(at));
      await page.evaluate(() => globalThis.mapEngine.invalidate());
      await page.waitForTimeout(Number(ms));
      continue;
    } else if (kind === 'ralenti') {
      const devtools = await page.context().newCDPSession(page);
      await devtools.send('Animation.enable');
      await devtools.send('Animation.setPlaybackRate', { playbackRate: 1 / x });
      // La séquence des mâts (#682) se joue au canvas, que le rythme des animations CDP n'atteint pas.
      await page.evaluate((rate) => (globalThis.__ralenti = rate), x);
    } else throw new Error(`--geste inconnu : ${gesture}`);
    await page.waitForTimeout(400);
  }
  await page.screenshot({ path: out });
  console.log(`capture : ${out} (${url})`);
} finally {
  await browser.close();
}
