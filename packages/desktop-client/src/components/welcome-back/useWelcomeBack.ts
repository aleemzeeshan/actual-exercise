import { useEffect, useRef, useState } from 'react';

import { send } from '@actual-app/core/platform/client/connection';
import { currentDay } from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { useLocalPref } from '#hooks/useLocalPref';
import { aqlQuery } from '#queries/aqlQuery';

import { buildUndoAcceptAll } from './acceptAll';
import type { AppliedCategorization, CurrentCategory } from './acceptAll';
import { decideWelcomeBack } from './decideWelcomeBack';

type WelcomeBackState = {
  isVisible: boolean;
  daysAway: number;
  dismiss: () => void;
  /** What the last "Accept all" categorized, until the panel is dismissed. */
  acceptedBatch: readonly AppliedCategorization[] | null;
  rememberAcceptedBatch: (batch: readonly AppliedCategorization[]) => void;
  /**
   * Reverts the remembered batch, then forgets it. Rejects, and keeps the
   * batch so it can be tried again, if the update fails.
   */
  undoAcceptedBatch: () => Promise<void>;
};

/**
 * Decides once, when the budget opens, whether to welcome the user back,
 * then records today as the last visit. Use it once, in the app shell, which
 * mounts again on every budget open. Visibility lives in memory only, so it
 * survives navigation and ends on Dismiss, a reload or reopening the budget.
 */
export function useWelcomeBack(): WelcomeBackState {
  const [lastSeen, setLastSeen] = useLocalPref('welcomeBack.lastSeen');
  // `currentDay()` is the fixed test date under Playwright and unit tests.
  const [today] = useState(currentDay);
  // Read the stored value once, before it is overwritten below.
  const [decision] = useState(() => decideWelcomeBack(lastSeen, today));
  const [isDismissed, setIsDismissed] = useState(false);
  const [acceptedBatch, setAcceptedBatch] = useState<
    readonly AppliedCategorization[] | null
  >(null);
  const hasRecordedVisit = useRef(false);

  useEffect(() => {
    if (hasRecordedVisit.current) {
      return;
    }
    hasRecordedVisit.current = true;
    setLastSeen(today);
  }, [setLastSeen, today]);

  return {
    isVisible: decision.show && !isDismissed,
    daysAway: decision.daysAway,
    dismiss: () => {
      setIsDismissed(true);
      setAcceptedBatch(null);
    },
    acceptedBatch,
    rememberAcceptedBatch: setAcceptedBatch,
    undoAcceptedBatch: async () => {
      if (!acceptedBatch) {
        return;
      }
      await undoAcceptAll(acceptedBatch);
      // Forget this batch only, in case another "Accept all" replaced it
      // meanwhile.
      setAcceptedBatch(batch => (batch === acceptedBatch ? null : batch));
    },
  };
}

/**
 * Reverts "Accept all" with one batch update of its own, not the app's undo,
 * so it can't undo a later, unrelated change. It re-reads the categories
 * first, so transactions re-categorized since are left alone.
 */
async function undoAcceptAll(applied: readonly AppliedCategorization[]) {
  const { data: current }: { data: CurrentCategory[] } = await aqlQuery(
    q('transactions')
      .filter({ id: { $oneof: applied.map(({ id }) => id) } })
      .select(['id', 'category'])
      // Split lines and the transactions themselves, as they were applied
      .options({ splits: 'all' }),
  );

  const { updated } = buildUndoAcceptAll(applied, current);
  if (updated.length > 0) {
    // Its own handler, so an open account page shows the reverted rows
    await send('transactions-revert-categories', { updated });
  }
}
