import type { CSSProperties, ReactNode } from 'react';
import { nationImage } from '@/emblems/Flag';
import { nationLabel } from '@/i18n/fr';
import type { Box } from '@/emblems/EngravedMap';
import { useLifting } from '@/data/sheets';
import { BLOCK_LAND_MS, BLOCK_STAGGER_MS, SHEET_LAND_MS, SHEET_LIFT_MS } from '@/domain/desk';

/**
 * **Le hors-saison : la une pour lire, la table pour jouer** (prototype validé du 14/10,
 * `WWS/prototypes/connexion-salon.html`). Chaque écran est un objet de l'état-major posé sur un
 * bureau sombre où le monde est gravé ; les règles visuelles sont dans `styles/off-season.css`,
 * toutes sous `.os`. Le bureau lui-même est à la racine (`Desk`) : il reste quand la page change.
 *
 * **Une page se soulève avant de céder la place** (#760) : ce qui porte `.laid` s'enlève du
 * bureau quand la suivante est prête, et ne répond plus à rien pendant ce temps.
 */
export function OffSeasonPage({ children }: { children: ReactNode }) {
  const lifting = useLifting(children !== null && children !== undefined);
  return (
    <div className="os" style={TURN}>
      <main className="os-main" data-lifting={lifting || undefined} inert={lifting}>
        {children}
      </main>
    </div>
  );
}

/** The page turn's durations, said once: the rules play what the page change waits for. */
const TURN = {
  '--sheet-lift': `${SHEET_LIFT_MS}ms`,
  '--sheet-land': `${SHEET_LAND_MS}ms`,
  '--block-land': `${BLOCK_LAND_MS}ms`,
  '--block-stagger': `${BLOCK_STAGGER_MS}ms`,
} as CSSProperties;

/** Le drapeau, 3:2, jamais déformé ; sans nation, un cadre hachuré. */
export function FlagChip({ nation, width = 33 }: { nation: string | null; width?: number }) {
  const image = nationImage(nation);
  return (
    <span
      className={`flag ${image === null ? 'none' : ''}`}
      style={{ width, ...(image === null ? {} : { backgroundImage: image }) }}
      {...(image === null
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': nationLabel(nation) })}
    />
  );
}

const ROMAN: ReadonlyArray<readonly [number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];

function roman(value: number): string {
  let left = value;
  return ROMAN.reduce((written, [amount, sign]) => {
    let out = written;
    while (left >= amount) {
      out += sign;
      left -= amount;
    }
    return out;
  }, '');
}

export const romanDate = (date: Date): string =>
  [date.getDate(), date.getMonth() + 1, date.getFullYear()].map(roman).join(' · ');

/** **Le télégramme s'écrit en capitales sans accents** (choix 17) ; les lecteurs d'écran lisent
 *  la phrase d'origine. */
export const telegraphese = (line: string): string =>
  line.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, ' ').toUpperCase();

/** Un instant pour `<input type="datetime-local">`, lu dans l'heure de qui le règle. */
export const localInput = (at: number): string =>
  new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** Les cadres de théâtre, en degrés — les mêmes que `THEATRES`, rangés comme la carte les lit. */
export const boxOf = (box: {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}): Box => [box.west, box.south, box.east, box.north];
