/**
 * Filter for transactions that still need a category. Shared by the
 * uncategorized count and the uncategorized transaction list, so every
 * surface agrees on the number.
 *
 * Excludes off-budget accounts, split parents (their children are counted
 * instead) and transfers between two on-budget accounts, which never take a
 * category.
 */
export function uncategorizedTransactionsFilter(accountField = 'account') {
  return {
    [`${accountField}.offbudget`]: false,
    category: null,
    is_parent: false,
    $or: [
      {
        'payee.transfer_acct.offbudget': true,
        'payee.transfer_acct': null,
      },
    ],
  };
}
