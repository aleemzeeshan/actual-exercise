import { uncategorizedTransactions } from '@actual-app/core/shared/uncategorized';

import { accountFilter } from '#queries';

import { uncategorizedBalance, uncategorizedCount } from './bindings';

// Safety checks: the title bar counter, the uncategorized total and the list
// page must all use the shared rule, so they can't drift apart again.
describe('uncategorized bindings', () => {
  it('counts with the shared rule', () => {
    expect(uncategorizedCount().query.serialize()).toEqual(
      uncategorizedTransactions().calculate({ $count: '$id' }).serialize(),
    );
  });

  it('totals with the shared rule', () => {
    expect(uncategorizedBalance().query.serialize()).toEqual(
      uncategorizedTransactions().calculate({ $sum: '$amount' }).serialize(),
    );
  });

  it('matches the filter on the uncategorized list page', () => {
    expect(uncategorizedTransactions().serialize().filterExpressions).toEqual([
      accountFilter('uncategorized'),
    ]);
  });
});
