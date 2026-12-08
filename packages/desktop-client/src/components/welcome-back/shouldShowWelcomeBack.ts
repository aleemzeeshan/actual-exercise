import * as monthUtils from '@actual-app/core/shared/months';

/**
 * Whether to greet someone with the "Welcome back" panel: true when the last
 * visit (`YYYY-MM-DD`) was 7 or more calendar days before `today`. A missing,
 * malformed or future last visit counts as a first open, so it never shows.
 */
export function shouldShowWelcomeBack(
  lastSeen: unknown,
  today: string,
): boolean {
  if (
    typeof lastSeen !== 'string' ||
    !monthUtils.isValidYearMonthDay(lastSeen)
  ) {
    return false;
  }
  return monthUtils.differenceInCalendarDays(today, lastSeen) >= 7;
}
