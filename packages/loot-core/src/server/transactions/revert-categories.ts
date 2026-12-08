import * as connection from '#platform/server/connection';
import type { CategoryEntity, TransactionEntity } from '#types/models';

import { batchUpdateTransactions } from '.';

/**
 * Sets the category of each given transaction, as one batch that learns
 * nothing, so no rules are created or changed. It is for reverting a batch of
 * categories from outside the account page, such as the Welcome back panel's
 * Undo. The account page ignores this tab's own changes, so afterwards it is
 * told the transactions changed. That isn't a sync event, as posted schedules
 * send, because a sync success would also reset the sync status shown in the
 * titlebar (clearing "Sync error" or "Offline").
 */
export async function revertCategories({
  updated,
}: {
  updated: Array<{
    id: TransactionEntity['id'];
    category: CategoryEntity['id'] | null;
  }>;
}) {
  await batchUpdateTransactions({
    // The server clears a category given null, but `TransactionEntity`
    // types `category` as optional rather than nullable.
    updated: updated as Array<Partial<TransactionEntity>>,
    learnCategories: false,
  });

  connection.send('transactions-changed');
}
