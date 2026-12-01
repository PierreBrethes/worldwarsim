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
});
