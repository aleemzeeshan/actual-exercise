import { describe, expect, it } from 'vitest';

import { shouldShowWelcomeBack } from './shouldShowWelcomeBack';

describe('shouldShowWelcomeBack', () => {
  it('does not show on the first open, when there is no last visit', () => {
    expect(shouldShowWelcomeBack(undefined, '2026-12-08')).toBe(false);
  });

  it('shows after 8 days away', () => {
    expect(shouldShowWelcomeBack('2026-11-30', '2026-12-08')).toBe(true);
  });

  it('shows after exactly 7 days away', () => {
    expect(shouldShowWelcomeBack('2026-12-01', '2026-12-08')).toBe(true);
  });

  it('does not show after 6 days away', () => {
    expect(shouldShowWelcomeBack('2026-12-02', '2026-12-08')).toBe(false);
  });

  it.each([
    ['later today', '2026-12-08'],
    ['tomorrow', '2026-12-09'],
    ['far in the future', '2030-01-01'],
  ])('does not show when the last visit is %s', (_, lastSeen) => {
    expect(shouldShowWelcomeBack(lastSeen, '2026-12-08')).toBe(false);
  });

  it('counts calendar days across a month boundary', () => {
    expect(shouldShowWelcomeBack('2026-11-28', '2026-12-05')).toBe(true);
    expect(shouldShowWelcomeBack('2026-11-29', '2026-12-05')).toBe(false);
  });

  it('counts calendar days across a year boundary', () => {
    expect(shouldShowWelcomeBack('2026-12-26', '2027-01-02')).toBe(true);
    expect(shouldShowWelcomeBack('2026-12-27', '2027-01-02')).toBe(false);
  });

  it('counts the leap day in February', () => {
    expect(shouldShowWelcomeBack('2028-02-24', '2028-03-02')).toBe(true);
    expect(shouldShowWelcomeBack('2028-02-25', '2028-03-02')).toBe(false);
  });

  it.each([
    ['an impossible day', '2026-02-30'],
    ['slashes instead of dashes', '2026/11/01'],
    ['a timestamp', '2026-11-01T10:00:00'],
    ['a month only', '2026-11'],
    ['text', 'last week'],
    ['an empty string', ''],
    ['a number', 1764547200000],
    ['null', null],
  ])('does not show when the last visit is malformed (%s)', (_, lastSeen) => {
    expect(shouldShowWelcomeBack(lastSeen, '2026-12-08')).toBe(false);
  });
});
