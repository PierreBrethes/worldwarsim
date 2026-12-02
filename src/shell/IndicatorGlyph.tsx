import type { CSSProperties, ReactNode } from 'react';
import type { EdgeCategory, Layer } from '@/domain/indicators';
import { Glyph } from './Glyph';

/**
 * The game's pictograms. Port, airfield and barracks mark nothing yet: the projection
 * buildings of ADR 0013 are not implemented. They are declared here so that when the day
 * comes there is only wiring to write, never a drawing to find.
 */
export type PictogramName =
  | 'outpost'
  | 'port'
  | 'airfield'
  | 'barracks'
  | 'construction'
  | 'forces'
  | 'troops'
  | 'production'
  | 'nation'
  | 'replay'
  | 'intel'
  /** Le tas de caisses des objectifs neutres : une réserve, jamais une possession. */
  | 'supply'
  | 'journal';

/** Two weights per pictogram: stripped for 20 px, detailed for 40 px. */
export type PictogramWeight = 20 | 40;

/**
 * A pictogram is a mask, never an `<img>`: the PNG cuts, the `background-color` carries the
 * ink. Every state stays driven by the `color` already in place — the rail's on/off, the
 * category inks, the critical accent — instead of declining one file per state.
 */
export function Pictogram({
  pictogram,
  weight,
  size,
}: {
  pictogram: PictogramName;
  weight: PictogramWeight;
  size: number;
}) {
  const cut = `url('/pictograms/${pictogram}-${weight}.png')`;
  const mask: CSSProperties = {
    width: size,
    height: size,
    maskImage: cut,
    WebkitMaskImage: cut,
  };
  return <span className="picto" style={mask} aria-hidden />;
}

/**
 * One mark per category, and the same everywhere: what the rail lights is what parks at the
 * screen edge. Two drawings for the same category would make the toggle a guessing game.
 *
 * Categories of things carry their pictogram; the two movement marks stay drawn strokes,
 * whose arrow says a direction where a pictogram would only say a nature.
 */
export function IndicatorGlyph({ category, size = 19 }: { category: EdgeCategory; size?: number }) {
  const mark = MARK[category];
  return 'pictogram' in mark ? (
    <Pictogram pictogram={mark.pictogram} weight={20} size={size} />
  ) : (
    <Glyph size={size}>{mark.stroke}</Glyph>
  );
}

type Mark = { readonly pictogram: PictogramName } | { readonly stroke: ReactNode };

const MARK: Readonly<Record<EdgeCategory, Mark>> = {
  /**
   * A drawn stroke, not a pictogram: the fifteen buildings share no silhouette, and picking
   * one of them — the arsenal, the port — would say a nature where the bascule speaks of all
   * of them. The roof-and-chimney reads as "what stands", which is exactly the category.
   */
  buildings: {
    stroke: (
      <>
        <path d="M3.5 16.5v-6l4-3 4 3v6" />
        <path d="M11.5 16.5v-4h5v4" />
        <path d="M14 12.5v-3" />
        <path d="M2.5 16.5h15" />
      </>
    ),
  },
  /**
   * A drawn stroke again, and for the mirror reason: the five deposits each have their own
   * plate in `ResourcePlate`, and lighting the bascule with one of them — the drop, the
   * grain sack — would promise a filter on that resource. The seam under the ground line says
   * *what lies beneath*, which is the category.
   */
  deposits: {
    stroke: (
      <>
        <path d="M2.5 6.5h15" />
        <path d="M7 13.8 4.4 10.6 7 7.4l2.6 3.2z" />
        <path d="M14 16 12 13.4l2-2.6 2 2.6z" />
      </>
    ),
  },
  outposts: { pictogram: 'outpost' },
  objectives: { pictogram: 'supply' },
  constructions: { pictogram: 'construction' },
  forces: { pictogram: 'forces' },
  'my-movements': {
    stroke: (
      <>
        <path d="M3.5 10h11" />
        <path d="M11 6.2 14.8 10 11 13.8" />
      </>
    ),
  },
  inbound: {
    stroke: (
      <>
        <path d="M16.5 10h-8" />
        <path d="M12.2 6.2 8.5 10l3.7 3.8" />
        <circle cx="4.6" cy="10" r="1.7" />
      </>
    ),
  },
  intel: { pictogram: 'intel' },
  /** A mast with its pennant: the strategic points are masts on the board, and so at the rim. */
  strategic: {
    stroke: (
      <>
        <path d="M6.5 17V3.5" />
        <path d="M6.5 4.5h8l-2.2 2.8 2.2 2.8h-8" />
      </>
    ),
  },
};

/**
 * **The mark of each map layer, all drawn strokes**. The layer that lights a
 * category of edge tokens borrows its stroke, so the toggle and the rim speak alike; the crate
 * and the cabin are redrawn as strokes because the solid pictograms blot at the 20 px of the
 * card, beside the strokes.
 */
export function LayerGlyph({ layer, size = 20 }: { layer: Layer; size?: number }) {
  return <Glyph size={size}>{LAYER_MARK[layer]}</Glyph>;
}

function strokeOf(category: EdgeCategory): ReactNode {
  const mark = MARK[category];
  if (!('stroke' in mark)) throw new Error(`no stroke for ${category}`);
  return mark.stroke;
}

const LAYER_MARK: Readonly<Record<Layer, ReactNode>> = {
  buildings: strokeOf('buildings'),
  deposits: strokeOf('deposits'),
  /** The crate of the supply pictogram, as a stroke: three faces, one corner. */
  objectives: (
    <>
      <path d="M3 6.5 10 3l7 3.5v7.5L10 17.5 3 14z" />
      <path d="M3 6.5 10 10l7-3.5M10 10v7.5" />
    </>
  ),
  /** Two rings and the dotted link between them: the zones and the links, not the outpost. */
  'outpost-zones': (
    <>
      <circle cx="5.5" cy="13.5" r="3" />
      <circle cx="14.5" cy="6.5" r="3" />
      <path d="M7.9 11.6l4.2-3.2" strokeDasharray="1.4 1.2" />
    </>
  ),
  inbound: strokeOf('inbound'),
  race: strokeOf('strategic'),
  /** The frame of the screen, open on one side, and what lies beyond it. */
  offscreen: (
    <>
      <path d="M12.5 3.5H3.5v13h9" />
      <path d="M14.5 6.8 17.7 10l-3.2 3.2" />
      <path d="M9 10h8.4" strokeDasharray="1.6 1.4" />
    </>
  ),
  /** The ring of a city on the map, and the line of its name. */
  'city-names': (
    <>
      <circle cx="4.6" cy="12.6" r="2.1" />
      <path d="M8.6 12.6h9" />
      <path d="M8.6 8.2h6" strokeWidth="1.4" />
    </>
  ),
  /** A dashed loop back to its depot: the round, drawn as the ink draws it. */
  'tour-ink': (
    <>
      <path d="M10 3.5A6.5 6.5 0 1 1 3.5 10.6" strokeDasharray="2.4 1.6" />
      <path d="M1.2 12.4 3.5 9.6l2.3 2.8" />
      <circle cx="10" cy="10" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
};
