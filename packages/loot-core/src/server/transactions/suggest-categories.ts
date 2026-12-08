import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { q } from '#shared/query';
import { uncategorizedTransactionsFilter } from '#shared/uncategorized';
import type { CategoryEntity, TransactionEntity } from '#types/models';

import { runRules } from './transaction-rules';

export type CategorySuggestion = Pick<
  TransactionEntity,
  'id' | 'date' | 'payee' | 'amount'
> & {
  suggestedCategory: CategoryEntity['id'] | null;
};

type HistoryRow = {
  payee: string;
  category: string;
  count: number;
  last_date: number;
};

/**
 * Suggests a category for every uncategorized transaction, split lines
 * included: the category a matching rule would set, otherwise the one used
 * most often with the transaction's payee (ties go to the most recently
 * used), otherwise none. Only reads: rules run in memory and only the
 * category they set is used.
 */
export async function suggestCategories(): Promise<CategorySuggestion[]> {
  const { data: transactions } = (await aqlQuery(
    q('transactions').filter(uncategorizedTransactionsFilter()).select('*'),
  )) as { data: TransactionEntity[] };

  // Every payee's history in one query, however many transactions there are.
  // Transfers and split parents don't say anything about a payee's category.
  const history = await db.all<HistoryRow>(
    `SELECT t.payee, t.category, COUNT(*) AS count, MAX(t.date) AS last_date
       FROM v_transactions t
       JOIN payees p ON p.id = t.payee
       WHERE t.category IS NOT NULL
         AND t.is_parent = 0
         AND p.transfer_acct IS NULL
       GROUP BY t.payee, t.category`,
  );

  const bestByPayee = new Map<string, HistoryRow>();
  for (const row of history) {
    const best = bestByPayee.get(row.payee);
    if (
      !best ||
      row.count > best.count ||
      (row.count === best.count && row.last_date > best.last_date)
    ) {
      bestByPayee.set(row.payee, row);
    }
  }

  const accounts = new Map(
    (await db.getAccounts()).map(account => [account.id, account]),
  );

  const suggestions: CategorySuggestion[] = [];
  for (const transaction of transactions) {
    const { category: ruleCategory } = await runRules(transaction, accounts);
    suggestions.push({
      id: transaction.id,
      date: transaction.date,
      payee: transaction.payee,
      amount: transaction.amount,
      suggestedCategory:
        ruleCategory ??
        (transaction.payee && bestByPayee.get(transaction.payee)?.category) ??
        null,
    });
  }
  return suggestions;
}
