import type { ObjectExpression } from './query';

/**
 * The single definition of "an uncategorized transaction": one in an
 * on-budget account that has no category and isn't a split parent (its
 * children carry the categories). Transfers between two on-budget accounts
 * are left out: their category is always cleared, so they never need one.
 * Everything that counts or lists uncategorized transactions filters with
 * this.
 */
export function uncategorizedTransactionsFilter(): ObjectExpression {
  return {
    'account.offbudget': false,
    category: null,
    is_parent: false,
    $or: [
      { 'payee.transfer_acct': null },
      { 'payee.transfer_acct.offbudget': true },
    ],
  };
}
