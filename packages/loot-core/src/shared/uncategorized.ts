import { q } from './query';

// Transfers between two on-budget accounts can't take a category, so they
// don't count. Transfers to an off-budget account still need one, because
// the money leaves the budget.
export function uncategorizedFilter(accountField = 'account') {
  return {
    [`${accountField}.offbudget`]: false,
    category: null,
    is_parent: false,
    $or: [
      { 'payee.transfer_acct.offbudget': true },
      { 'payee.transfer_acct': null },
    ],
  };
}

export function uncategorizedTransactions() {
  return q('transactions').filter(uncategorizedFilter());
}
