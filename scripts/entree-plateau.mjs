/* global document -- the function handed to `page.waitForFunction` runs in the page. */

/**
 * **The board has entered**: its shell is mounted and no passage is under way, so the veil is
 * lifted, the camera has landed and the HUD is in (`data-entry`, `src/data/entrance.ts`). A
 * script that frames the camera or puts a hand on the board before that plays against the
 * entrance: the descent takes the camera back, and a hand on the board cuts it short.
 */
export const boardEntered = (page, timeout = 30_000) =>
  page.waitForFunction(
    () =>
      document.documentElement.classList.contains('on-board') &&
      document.documentElement.dataset.entry === undefined,
    null,
    { timeout },
  );
