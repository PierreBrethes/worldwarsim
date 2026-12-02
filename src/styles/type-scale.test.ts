import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * **Le HUD du plateau compose sur une échelle, et elle se vérifie ici** (#675, revue d'interface
 * du 29/11, n° 9). Le code comptait une quarantaine de tailles, de 7 à 76 px, et un tiers des
 * usages tombait sous 11 px avant le zoom d'interface : une taille écrite en dur ne se compare à
 * rien, et chacune avait l'air raisonnable seule. Les marches sont les jetons `--text-*` du
 * `@theme` ; ce fichier empêche qu'une taille arbitraire revienne dans le périmètre.
 *
 * Le périmètre est le HUD : `src/shell/` (moins ce que seules les pages hors jeu montent),
 * `src/routes/-plateau/`, la route du plateau et les règles de `src/styles/` qui ne servent
 * qu'eux. Les pages hors jeu et ce que `src/map/` dessine sur la carte n'y sont pas.
 */
const root = join(import.meta.dirname, '..', '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const FLOOR_PX = 11;

/** Montés par les seules pages hors jeu (une, connexion, invitation, crédits). */
const OFF_GAME = new Set([
  'src/shell/EntrySheet.tsx',
  'src/shell/Masthead.tsx',
  'src/shell/Telegram.tsx',
  'src/shell/final-edition',
]);

/**
 * Montés hors du plateau, donc au pixel de `main` : une taille de moins y changerait une page que
 * #675 ne touche pas. `ChargeBar` et `CueBubble` sont posés par `src/map/` (étiquettes et
 * cargaisons de la carte), `notifications` sur toutes les pages, `TelegraphThread` par le salon.
 */
const MOUNTED_OFF_BOARD = new Set([
  'src/shell/ErrorScreen.tsx',
  'src/shell/DestroyButton.tsx',
  'src/shell/TelegraphPanel.tsx',
  'src/shell/TelegraphThread.tsx',
  'src/shell/Stamp.tsx',
  'src/shell/notifications.tsx',
  'src/shell/ChargeBar.tsx',
  'src/shell/CueBubble.tsx',
]);

/**
 * **Montés hors du plateau, mais lus sur le plateau** : le télégraphe, les avis et le bouton
 * détruire gardent hors jeu leurs tailles de `main`, et y portent le plancher par le variant
 * `board:` (`index.css`). Chaque taille sous 11 px y va avec son `board:text-*` sur la même ligne.
 */
const RAISED_ON_BOARD = [
  'src/shell/TelegraphPanel.tsx',
  'src/shell/TelegraphThread.tsx',
  'src/shell/notifications.tsx',
  'src/shell/DestroyButton.tsx',
];

/** Redessiné par un autre fil (le bouton Sonder) : il garde ses tailles jusqu'à sa refonte. */
const REDRAWN_ELSEWHERE = new Set(['src/shell/SweepButton.tsx']);

const sourceFiles = (directory: string): ReadonlyArray<string> =>
  readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = `${directory}/${entry.name}`;
    if (OFF_GAME.has(path) || MOUNTED_OFF_BOARD.has(path) || REDRAWN_ELSEWHERE.has(path)) return [];
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });

const HUD_SOURCES = [
  ...sourceFiles('src/shell'),
  ...sourceFiles('src/routes/-plateau'),
  'src/routes/plateau.tsx',
];

/** Les feuilles de style du HUD seul, entières ou par règle quand le fichier est partagé. */
const HUD_SHEETS = ['src/styles/tour-sheet.css'];
const HUD_RULES_OF_INDEX = ['.reserve-tag', '[data-bin][data-holding]::after'];

const ARBITRARY_IN_SOURCE = [
  /text-\[[0-9.]+px\]/g,
  /fontSize:\s*[0-9.]+\b/g,
  /fontSize:[^,}\n]*\?\s*[0-9.]+\s*:\s*[0-9.]+/g,
  /fontSize:\s*['"`][0-9.]+px/g,
];
const ARBITRARY_IN_CSS = [/font-size:\s*[0-9.]+px/g, /font:[^;]*?\b[0-9.]+px/g];

const SCALE_ON_BOARD = /(?<![\w-])board:text-(fine|small|body|lead|title|head|display)(?![\w-])/;
const SCALE_CLASS = /(?<![\w-])text-(fine|small|body|lead|title|head|display)(?![\w-])/g;
/** Les tailles par défaut de Tailwind (`text-sm`…) restent dans le thème et n'ont rien à faire dans le HUD. */
const DEFAULT_TAILWIND_SIZE = /(?<![\w-])text-(?:xs|sm|base|lg|xl|[2-9]xl)(?![\w-])/g;
/** Un `fontSize` calculé par l'aide `u(N)` ou `uText(N)` : le nombre est la taille au zoom de 100 %. */
const FONT_SIZE_THROUGH_U = /fontSize:[^\n]*?\bu(?:Text)?\((\d+(?:\.\d+)?)\)/g;

const offenders = (path: string, text: string, patterns: ReadonlyArray<RegExp>) =>
  patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => `${path}: ${match[0]}`));

const ruleOf = (css: string, selector: string): string => {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`${selector} : règle absente de index.css`);
  return css.slice(at, css.indexOf('}', at));
};

describe('l’échelle typographique du HUD', () => {
  const steps = [...read('src/styles/index.css').matchAll(/--text-([a-z]+):\s*([0-9.]+)px;/g)].map(
    ([, name, px]) => ({ name: name!, px: Number(px) }),
  );

  it('compte six ou sept marches, aucune sous le plancher', () => {
    expect(steps.length).toBeGreaterThanOrEqual(6);
    expect(steps.length).toBeLessThanOrEqual(7);
    expect(Math.min(...steps.map((step) => step.px))).toBe(FLOOR_PX);
  });

  it('n’écrit aucune taille de texte hors de l’échelle dans le HUD', () => {
    const index = read('src/styles/index.css');
    expect([
      ...HUD_SOURCES.flatMap((path) => offenders(path, read(path), ARBITRARY_IN_SOURCE)),
      ...HUD_SHEETS.flatMap((path) => offenders(path, read(path), ARBITRARY_IN_CSS)),
      ...HUD_RULES_OF_INDEX.flatMap((selector) =>
        offenders(`index.css ${selector}`, ruleOf(index, selector), ARBITRARY_IN_CSS),
      ),
    ]).toEqual([]);
  });

  it('n’utilise que des classes de l’échelle qui existent dans le thème', () => {
    const declared = new Set(steps.map((step) => step.name));
    const used = HUD_SOURCES.flatMap((path) =>
      [...read(path).matchAll(SCALE_CLASS)].map((match) => ({ path, name: match[1]! })),
    );
    expect(used.length).toBeGreaterThan(0);
    expect(
      used
        .filter(({ name }) => !declared.has(name))
        .map(({ path, name }) => `${path}: text-${name}`),
    ).toEqual([]);
    expect(
      HUD_SOURCES.flatMap((path) => offenders(path, read(path), [DEFAULT_TAILWIND_SIZE])),
    ).toEqual([]);
  });

  it('ne calcule aucune taille de texte sous le plancher par l’aide u(N)', () => {
    const tooSmall = HUD_SOURCES.flatMap((path) =>
      [...read(path).matchAll(FONT_SIZE_THROUGH_U)]
        .filter((match) => Number(match[1]) < FLOOR_PX)
        .map((match) => `${path}: ${match[0]}`),
    );
    expect(tooSmall).toEqual([]);
  });

  it('porte au plancher, sur le plateau, le texte des pièces montées aussi hors du plateau', () => {
    const under = RAISED_ON_BOARD.flatMap((path) =>
      read(path)
        .split('\n')
        .filter((line) =>
          [...line.matchAll(/(?<![\w:-])text-\[([0-9.]+)px\]/g)].some(
            (match) => Number(match[1]) < FLOOR_PX,
          ),
        )
        .filter((line) => !SCALE_ON_BOARD.test(line))
        .map((line) => `${path}: ${line.trim()}`),
    );
    expect(under).toEqual([]);
  });

  it('tient la taille de texte de la feuille de marche au plancher quel que soit le zoom', () => {
    const sheet = read('src/shell/MarchSheet.tsx');
    // `u` borne les longueurs à px / 1,2 : à 12 px cela tombe à 10. Un texte passe par `uText`.
    expect(sheet).not.toMatch(/fontSize:[^\n]*\bu\(/);
    const floor = /const TEXT_FLOOR = (\d+);/.exec(sheet);
    expect(floor, 'TEXT_FLOOR absent de MarchSheet').not.toBeNull();
    expect(Number(floor![1])).toBeGreaterThanOrEqual(FLOOR_PX);
    expect(sheet).toMatch(/const uText[\s\S]*?TEXT_FLOOR/);
  });

  it('porte les surtitres du plateau à 11 px au moins, sans toucher à la règle des pages hors jeu', () => {
    const index = read('src/styles/index.css');
    for (const selector of ['.on-board .eyebrow', '.on-board .eyebrow-dark']) {
      const size = /font-size:\s*([0-9.]+)px/.exec(ruleOf(index, selector));
      expect(size, `${selector} sans font-size en px`).not.toBeNull();
      expect(Number(size![1])).toBeGreaterThanOrEqual(FLOOR_PX);
    }
    // La règle globale sert aussi la connexion, l'accueil et la carte : elle garde ses 10 px.
    expect(ruleOf(index, '.eyebrow')).toMatch(/font-size:\s*10px/);
  });
});
