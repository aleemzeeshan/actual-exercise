import * as db from '#server/db';
import type { CategoryEntity, TransactionEntity } from '#types/models';

import { runRules } from './transaction-rules';

/** The category suggested for a transaction, and where it came from. */
export type CategorySuggestionResult = {
  id: TransactionEntity['id'];
  category: CategoryEntity['id'] | null;
  source: 'rule' | 'payee' | null;
};

/**
 * Suggests a category for each of the given transactions, in order:
 *
 * 1. the category a rule would set, running the rules without saving,
 *    unless that category has been deleted;
 * 2. otherwise the payee's most common category in its history;
 * 3. otherwise nothing.
 *
 * Payee history is every categorized transaction of the payee, split lines
 * included, leaving out split parents, deleted transactions (and lines of
 * deleted splits), deleted categories and the transactions being suggested
 * for. It is read in one query for all the payees. Writes nothing.
 */
export async function suggestCategories({
  ids,
}: {
  ids: Array<TransactionEntity['id']>;
}): Promise<CategorySuggestionResult[]> {
  const transactions = await getTransactions(ids);

  const accounts = new Map(
    (await db.getAccounts()).map(account => [account.id, account]),
  );
  const ruleCategories = new Map<
    TransactionEntity['id'],
    CategoryEntity['id']
  >();
  for (const transaction of transactions) {
    const { category } = await runRules(transaction, accounts, {
      createPayees: false,
    });
    if (category && category !== transaction.category) {
      ruleCategories.set(transaction.id, category);
    }
  }
  // Deleting a category leaves the rules that set it unchanged, so a rule
  // can still name a deleted category. That is no suggestion.
  const liveCategories = await getLiveCategories([
    ...new Set(ruleCategories.values()),
  ]);
  for (const [id, category] of ruleCategories) {
    if (!liveCategories.has(category)) {
      ruleCategories.delete(id);
    }
  }

  const historyByPayee = await getPayeeHistory(
    transactions.flatMap(transaction =>
      transaction.payee && !ruleCategories.has(transaction.id)
        ? [transaction.payee]
        : [],
    ),
    ids,
  );

  const payees = new Map(
    transactions.map(transaction => [transaction.id, transaction.payee]),
  );
  return ids.map(id => {
    const ruleCategory = ruleCategories.get(id);
    if (ruleCategory) {
      return { id, category: ruleCategory, source: 'rule' };
    }
    const payee = payees.get(id);
    const payeeCategory = payee
      ? mostCommonCategory(historyByPayee.get(payee) ?? [])
      : null;
    if (payeeCategory) {
      return { id, category: payeeCategory, source: 'payee' };
    }
    return { id, category: null, source: null };
  });
}

/**
 * The category used most often in a payee's history, given newest first.
 * A tie goes to the category among them that was used most recently. There
 * is no minimum count: a single past transaction is enough.
 */
function mostCommonCategory(
  categoriesNewestFirst: readonly CategoryEntity['id'][],
): CategoryEntity['id'] | null {
  const counts = new Map<CategoryEntity['id'], number>();
  for (const category of categoriesNewestFirst) {
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }

  // Map keeps insertion order, so the first category seen (the most recent)
  // wins a tie
  let winner: CategoryEntity['id'] | null = null;
  let winnerCount = 0;
  for (const [category, count] of counts) {
    if (count > winnerCount) {
      winner = category;
      winnerCount = count;
    }
  }
  return winner;
}

function placeholders(values: readonly unknown[]) {
  return values.map(() => '?').join(', ');
}

async function getTransactions(
  ids: Array<TransactionEntity['id']>,
): Promise<TransactionEntity[]> {
  if (ids.length === 0) {
    return [];
  }
  return db.selectWithSchema(
    'transactions',
    `SELECT * FROM v_transactions WHERE id IN (${placeholders(ids)})`,
    ids,
  );
}

/** Those of the given categories that haven't been deleted. */
async function getLiveCategories(
  categories: Array<CategoryEntity['id']>,
): Promise<Set<CategoryEntity['id']>> {
  if (categories.length === 0) {
    return new Set();
  }
  const rows = await db.all<{ id: string }>(
    `SELECT id FROM categories
     WHERE id IN (${placeholders(categories)}) AND tombstone = 0`,
    categories,
  );
  return new Set(rows.map(row => row.id));
}

/** Each payee's past categories, newest first. */
async function getPayeeHistory(
  payees: Array<NonNullable<TransactionEntity['payee']>>,
  excludedIds: Array<TransactionEntity['id']>,
): Promise<Map<string, CategoryEntity['id'][]>> {
  const uniquePayees = [...new Set(payees)];
  const history = new Map<string, CategoryEntity['id'][]>();
  if (uniquePayees.length === 0) {
    return history;
  }

  // `v_transactions` already leaves out deleted transactions, lines of
  // deleted splits and deleted categories
  const rows = await db.all<{ id: string; payee: string; category: string }>(
    `SELECT id, payee, category FROM v_transactions
     WHERE payee IN (${placeholders(uniquePayees)})
       AND category IS NOT NULL
       AND is_parent = 0
     ORDER BY date DESC, sort_order DESC, id`,
    uniquePayees,
  );

  const excluded = new Set(excludedIds);
  for (const row of rows) {
    if (!excluded.has(row.id)) {
      const categories = history.get(row.payee) ?? [];
      categories.push(row.category);
      history.set(row.payee, categories);
    }
  }
  return history;
}
