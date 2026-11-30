import { useLayoutEffect, useState } from 'react';
import type { AnyRouter } from '@tanstack/react-router';
import { liftHoldOf } from '@/domain/desk';
import { mapMotionNow } from './mapMotion';

/** A sheet laid on the desk, as the page change speaks to it: lift, or lie back. */
type Sheet = (lifting: boolean) => void;

/** The sheets on the desk now: a page registers its own while it is mounted. */
const laid = new Set<Sheet>();

/**
 * **A sheet of the desk knows when it is being lifted** (#760): true from the moment the next
 * page is ready until it takes its place. The sheet plays its lift on it and answers nothing
 * meanwhile. A page that has laid nothing yet (it waits for its own answers, or only leads
 * elsewhere) is not on the desk: nothing is held for it.
 */
export function useLifting(isLaid: boolean): boolean {
  const [lifting, setLifting] = useState(false);
  // A layout effect: a page gone must be off the desk before the change that removed it settles.
  useLayoutEffect(() => {
    if (!isLaid) return;
    laid.add(setLifting);
    return () => {
      laid.delete(setLifting);
    };
  }, [isLaid]);
  return lifting;
}

/** The latest held change: an older one, replaced during its lift, must not undo the newer's. */
let turn = 0;

/**
 * **A page change waits for the sheets to lift** (#760). The router hands every page change to
 * `startViewTransition` once the next page's code and data are there, a replaced one excepted;
 * it is the one seam through which Back, a link, a redirect's arrival and `navigate` all pass.
 * The sheets are told to lift there, and the change goes on when they are off the desk.
 *
 * A change replaced during the lift commits nothing: its sheets are still on the desk, and are
 * laid back, unless a newer change is already lifting them. So is a sheet that stays through the
 * change (one invitation to another). Laid back is the safe state: a replacement still loading
 * finds its page readable in the meantime, and lifts it again once it is ready.
 */
export function holdForSheets(router: AnyRouter): void {
  const change = router.startViewTransition;
  router.startViewTransition = async (commit) => {
    const hold = liftHoldOf({
      from: router.state.resolvedLocation?.pathname,
      to: router.state.location.pathname,
      motion: mapMotionNow(),
    });
    const lifted = hold === 0 ? [] : [...laid];
    if (lifted.length === 0) {
      await change(commit);
      return;
    }
    turn += 1;
    const mine = turn;
    for (const sheet of lifted) sheet(true);
    await new Promise((resolve) => setTimeout(resolve, hold));
    try {
      await change(commit);
    } finally {
      // A sheet the change has removed hears nothing: telling it so is a no-op.
      if (mine === turn) for (const sheet of lifted) sheet(false);
    }
  };
}
