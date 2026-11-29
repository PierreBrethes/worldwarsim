/**
 * **The interface zoom while the player has chosen none** (#749), a percentage. One default for
 * every window cut the right end of the top band on a laptop, at arrival, with nothing to say the
 * remedy sat in the settings.
 */

/** What the screen says of itself: its width in CSS pixels, whether the surfaces are sheets
 *  (`NARROW`) and whether the main pointer is a finger (`COARSE`). */
type Screen = {
  readonly width: number;
  readonly narrow: boolean;
  readonly coarse: boolean;
};

export const MIN_HUD_SCALE = 100;
export const MAX_HUD_SCALE = 200;

/** The finger and the narrow layout were drawn at this zoom, and stay there. */
const HANDHELD_HUD_SCALE = 120;

/**
 * The widest zoom the top band holds at, by window width, widest first.
 * @a-mesurer read on one demo Mondiale's top band (29/11, 1366 to 1600 px); to adjust on the preprod
 */
const DESK_HUD_SCALES = [
  { from: 1500, scale: 120 },
  { from: 1400, scale: 110 },
] as const;

/** Under the last step the band is cut at any zoom: the setting's floor is the least bad. */
export function defaultHudScaleOf({ width, narrow, coarse }: Screen): number {
  if (narrow || coarse) return HANDHELD_HUD_SCALE;
  return DESK_HUD_SCALES.find((step) => width >= step.from)?.scale ?? MIN_HUD_SCALE;
}
