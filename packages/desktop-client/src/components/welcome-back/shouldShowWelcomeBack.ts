import * as monthUtils from '@actual-app/core/shared/months';

export const WELCOME_BACK_AFTER_DAYS = 7;

// A missing or invalid last visit counts as a first open: no panel.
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
  return (
    monthUtils.differenceInCalendarDays(today, lastSeen) >=
    WELCOME_BACK_AFTER_DAYS
  );
}
