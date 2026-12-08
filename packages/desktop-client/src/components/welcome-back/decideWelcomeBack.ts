import { differenceInCalendarDays, format, isValid, parseISO } from 'date-fns';

export const WELCOME_BACK_MIN_DAYS_AWAY = 7;

export type WelcomeBackDecision = {
  show: boolean;
  daysAway: number;
};

const NOT_SHOWN: WelcomeBackDecision = { show: false, daysAway: 0 };

/**
 * Decides whether to welcome the user back, given the last day this budget
 * was opened on this device and today (both `YYYY-MM-DD`). Pure: callers
 * read and write the last-seen value themselves.
 *
 * A missing or malformed value counts as a first open, and a date in the
 * future is ignored, so neither shows the panel.
 */
export function decideWelcomeBack(
  lastSeen: unknown,
  today: string,
): WelcomeBackDecision {
  const lastSeenDate = parseDay(lastSeen);
  if (lastSeenDate === null) {
    return NOT_SHOWN;
  }

  const daysAway = differenceInCalendarDays(parseISO(today), lastSeenDate);
  if (daysAway < 0) {
    return NOT_SHOWN;
  }
  return { show: daysAway >= WELCOME_BACK_MIN_DAYS_AWAY, daysAway };
}

function parseDay(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const date = parseISO(value);
  // Round-trip to reject dates like 2016-02-30 that would roll over.
  if (!isValid(date) || format(date, 'yyyy-MM-dd') !== value) {
    return null;
  }
  return date;
}
