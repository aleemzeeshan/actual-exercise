import { readLastSeen, shouldShowWelcomeBack } from './useWelcomeBack';

describe('shouldShowWelcomeBack', () => {
  const today = '2026-12-09';

  it('shows after exactly 7 days away', () => {
    expect(shouldShowWelcomeBack('2026-12-02', today)).toBe(true);
  });

  it('shows after more than 7 days away, across a month boundary', () => {
    expect(shouldShowWelcomeBack('2026-10-30', today)).toBe(true);
  });

  it('does not show after 6 days away', () => {
    expect(shouldShowWelcomeBack('2026-12-03', today)).toBe(false);
  });

  it('does not show when the budget was last opened today', () => {
    expect(shouldShowWelcomeBack(today, today)).toBe(false);
  });

  it('does not show on the first open of a budget', () => {
    expect(shouldShowWelcomeBack(undefined, today)).toBe(false);
  });

  it.each(['', 'yesterday', '2026-13-01', '2026-02-30', '2026-12-2'])(
    'does not show when the stored date is malformed (%j)',
    lastSeen => {
      expect(shouldShowWelcomeBack(lastSeen, today)).toBe(false);
    },
  );

  it('does not show when the stored date is in the future', () => {
    expect(shouldShowWelcomeBack('2026-12-20', today)).toBe(false);
  });
});

describe('readLastSeen', () => {
  it('reads the JSON-quoted date the app writes', () => {
    expect(readLastSeen('"2026-12-01"')).toBe('2026-12-01');
  });

  it('reads a bare date, as QA tooling may write it', () => {
    expect(readLastSeen('2026-12-01')).toBe('2026-12-01');
  });

  it('passes other text on, for the show decision to reject', () => {
    expect(readLastSeen('yesterday')).toBe('yesterday');
    expect(shouldShowWelcomeBack(readLastSeen('yesterday'), '2026-12-09')).toBe(
      false,
    );
  });

  it('ignores JSON that is not a string', () => {
    expect(readLastSeen('20261201')).toBeUndefined();
    expect(readLastSeen('null')).toBeUndefined();
  });
});
