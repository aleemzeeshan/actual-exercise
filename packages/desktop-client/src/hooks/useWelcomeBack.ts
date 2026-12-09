import { useEffect, useEffectEvent, useState } from 'react';

import {
  currentDay,
  differenceInCalendarDays,
  isValidYearMonthDay,
} from '@actual-app/core/shared/months';
import { useLocalStorage } from 'usehooks-ts';

import { useMetadataPref } from './useMetadataPref';

const DAYS_AWAY_THRESHOLD = 7;

/**
 * Whether to greet the user with the "Welcome back" panel, given the day
 * this budget was last opened on this device and today's date (both
 * `YYYY-MM-DD`). A missing value means this is the first open. Malformed or
 * future values are treated as "don't show".
 */
export function shouldShowWelcomeBack(
  lastSeen: string | undefined,
  today: string,
): boolean {
  if (!lastSeen || !isValidYearMonthDay(lastSeen)) {
    return false;
  }
  return differenceInCalendarDays(today, lastSeen) >= DAYS_AWAY_THRESHOLD;
}

/**
 * Decides once, when the budget is opened, whether to show the "Welcome
 * back" panel, then records today as the last visit. Mount it once per
 * budget (keyed by budget id) so the decision runs on each budget open.
 */
export function useWelcomeBack() {
  const [lastSeen, setLastSeen] = useLastSeenPref();
  const [isVisible, setIsVisible] = useState(() =>
    shouldShowWelcomeBack(lastSeen, currentDay()),
  );

  const recordVisit = useEffectEvent(() => setLastSeen(currentDay()));
  useEffect(() => recordVisit(), []);

  return { isVisible, dismiss: () => setIsVisible(false) };
}

/**
 * The `welcomeBack.lastSeen` local pref. Like every local pref it is stored
 * as JSON (`"2026-12-01"`), but QA tooling may write a bare `2026-12-01`, so
 * both are read. Anything else is passed on as-is, and the show decision
 * treats it as malformed.
 */
function useLastSeenPref() {
  const [budgetId] = useMetadataPref('id');
  return useLocalStorage<string | undefined>(
    `${budgetId}-welcomeBack.lastSeen`,
    undefined,
    {
      deserializer: readLastSeen,
      serializer: JSON.stringify,
    },
  );
}

export function readLastSeen(stored: string): string | undefined {
  try {
    const value: unknown = JSON.parse(stored);
    return typeof value === 'string' ? value : undefined;
  } catch {
    return stored;
  }
}
