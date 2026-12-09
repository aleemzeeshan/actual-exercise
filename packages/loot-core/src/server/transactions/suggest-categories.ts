import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { q } from '#shared/query';
import type { TransactionEntity } from '#types/models';

import { getProbableCategory, runRules } from './transaction-rules';

export type CategorySuggestion =
  | { id: string; category: string; source: 'rule' | 'payee' }
  | { id: string; category: null; source: null };

// Same window the app uses when it learns a payee's category.
const PAYEE_HISTORY_SIZE = 5;

/**
 * Suggests a category for each transaction: a category an existing rule
 * would set wins; otherwise the payee's usual category, learned the same way
 * the app learns categories (most common among the payee's latest
 * categorized transactions, needing at least 3 matches). Results are in the
 * same order as `ids`.
 */
export async function suggestCategories({
  ids,
}: {
  ids: Array<TransactionEntity['id']>;
}): Promise<CategorySuggestion[]> {
  if (ids.length === 0) {
    return [];
  }

  const { data: transactions } = (await aqlQuery(
    q('transactions')
      .filter({ id: { $oneof: ids } })
      .options({ splits: 'inline' })
      .select('*'),
  )) as { data: TransactionEntity[] };
  const transactionsById = new Map(transactions.map(t => [t.id, t]));

  const payeeHistory = await getCategorizedHistoryByPayee(
    transactions.map(t => t.payee).filter((p): p is string => !!p),
  );

  const suggestions: CategorySuggestion[] = [];
  for (const id of ids) {
    const transaction = transactionsById.get(id);
    suggestions.push(
      transaction
        ? await suggestCategory(transaction, payeeHistory)
        : { id, category: null, source: null },
    );
  }
  return suggestions;
}

async function suggestCategory(
  transaction: TransactionEntity,
  payeeHistory: Map<string, Array<{ category: string }>>,
): Promise<CategorySuggestion> {
  const { id } = transaction;

  const withRules = await runRules(transaction);
  if (withRules.category && withRules.category !== transaction.category) {
    return { id, category: withRules.category, source: 'rule' };
  }

  const history = transaction.payee
    ? payeeHistory.get(transaction.payee)
    : undefined;
  const category = history ? getProbableCategory(history) : null;
  if (category) {
    return { id, category, source: 'payee' };
  }

  return { id, category: null, source: null };
}

/**
 * Latest categorized transactions per payee, newest first, applying the
 * same filters as the app's category learning (no split parents, open
 * accounts, payees that learn categories).
 */
async function getCategorizedHistoryByPayee(payeeIds: string[]) {
  const history = new Map<string, Array<{ category: string }>>();
  const uniquePayeeIds = [...new Set(payeeIds)];
  if (uniquePayeeIds.length === 0) {
    return history;
  }

  const rows = await db.all<{ payee: string; category: string }>(
    `SELECT t.payee, t.category FROM v_transactions t
     LEFT JOIN accounts a ON a.id = t.account
     LEFT JOIN payees p ON p.id = t.payee
     WHERE t.payee IN (${uniquePayeeIds.map(() => '?').join(', ')})
       AND t.category IS NOT NULL
       AND t.is_parent = 0 AND a.closed = 0 AND p.learn_categories = 1
     ORDER BY t.date DESC, t.sort_order DESC`,
    uniquePayeeIds,
  );

  for (const row of rows) {
    const payeeRows = history.get(row.payee) ?? [];
    if (payeeRows.length < PAYEE_HISTORY_SIZE) {
      payeeRows.push({ category: row.category });
      history.set(row.payee, payeeRows);
    }
  }
  return history;
}
