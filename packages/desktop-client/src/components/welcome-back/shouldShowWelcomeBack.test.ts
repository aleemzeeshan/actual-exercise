import { describe, expect, it } from 'vitest';

import { shouldShowWelcomeBack } from './shouldShowWelcomeBack';

const today = '2026-12-08';

describe('shouldShowWelcomeBack', () => {
  it('does not show on the first open (no last visit stored)', () => {
    expect(shouldShowWelcomeBack(undefined, today)).toBe(false);
  });

  it.each([
    ['not a date', 'yesterday'],
    ['a month only', '2026-12'],
    ['an impossible date', '2026-02-30'],
    ['a number', 20261201],
    ['null', null],
  ])('treats an invalid last visit (%s) as a first open', (_, lastSeen) => {
    expect(shouldShowWelcomeBack(lastSeen, today)).toBe(false);
  });

  it('does not show when the last visit was 6 days ago', () => {
    expect(shouldShowWelcomeBack('2026-12-02', today)).toBe(false);
  });

  it('does not show when the last visit was today', () => {
    expect(shouldShowWelcomeBack('2026-12-08', today)).toBe(false);
  });

  it('shows when the last visit was exactly 7 days ago', () => {
    expect(shouldShowWelcomeBack('2026-12-01', today)).toBe(true);
  });

  it('shows when the last visit was 30 days ago, across a month end', () => {
    expect(shouldShowWelcomeBack('2026-11-08', today)).toBe(true);
  });

  it('does not show when the last visit is in the future', () => {
    expect(shouldShowWelcomeBack('2026-12-20', today)).toBe(false);
  });
});
