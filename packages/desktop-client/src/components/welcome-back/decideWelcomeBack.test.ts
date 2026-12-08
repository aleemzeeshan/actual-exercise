import { decideWelcomeBack } from './decideWelcomeBack';

describe('decideWelcomeBack', () => {
  it.each([
    { name: 'missing value (first open)', lastSeen: undefined },
    { name: 'empty string', lastSeen: '' },
    { name: 'non-date string', lastSeen: 'yesterday' },
    { name: 'impossible date', lastSeen: '2016-02-30' },
    { name: 'month out of range', lastSeen: '2016-13-01' },
    { name: 'date with a time', lastSeen: '2016-12-01T10:00:00' },
    { name: 'month only', lastSeen: '2016-12' },
    { name: 'unpadded date', lastSeen: '2016-1-1' },
    // QA tooling writes localStorage directly, so the value may not be a string.
    { name: 'number', lastSeen: 20161225 },
    { name: 'date one day in the future', lastSeen: '2017-01-02' },
    { name: 'date years in the future', lastSeen: '2030-06-15' },
  ])('does not show for a $name', ({ lastSeen }) => {
    expect(decideWelcomeBack(lastSeen, '2017-01-01')).toEqual({
      show: false,
      daysAway: 0,
    });
  });

  it.each([
    { lastSeen: '2017-01-01', today: '2017-01-01', show: false, daysAway: 0 },
    { lastSeen: '2016-12-26', today: '2017-01-01', show: false, daysAway: 6 },
    { lastSeen: '2016-12-25', today: '2017-01-01', show: true, daysAway: 7 },
    { lastSeen: '2016-03-14', today: '2017-01-01', show: true, daysAway: 293 },
    // Month boundaries
    { lastSeen: '2017-01-31', today: '2017-02-06', show: false, daysAway: 6 },
    { lastSeen: '2017-01-31', today: '2017-02-07', show: true, daysAway: 7 },
    { lastSeen: '2017-04-30', today: '2017-05-07', show: true, daysAway: 7 },
    // February in leap and non-leap years
    { lastSeen: '2016-02-24', today: '2016-03-01', show: false, daysAway: 6 },
    { lastSeen: '2017-02-23', today: '2017-03-02', show: true, daysAway: 7 },
    { lastSeen: '2016-02-29', today: '2016-03-07', show: true, daysAway: 7 },
    // Year boundaries
    { lastSeen: '2016-12-27', today: '2017-01-02', show: false, daysAway: 6 },
    { lastSeen: '2016-12-31', today: '2017-01-07', show: true, daysAway: 7 },
    { lastSeen: '2015-01-01', today: '2017-01-01', show: true, daysAway: 731 },
  ])(
    'counts calendar days: $lastSeen → $today is $daysAway days',
    ({ lastSeen, today, show, daysAway }) => {
      expect(decideWelcomeBack(lastSeen, today)).toEqual({ show, daysAway });
    },
  );
});
