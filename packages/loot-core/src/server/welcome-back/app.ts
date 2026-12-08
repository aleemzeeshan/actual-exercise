import { createApp } from '#server/app';
import { aqlQuery } from '#server/aql';
import { mutator } from '#server/mutators';
import { batchUpdateTransactions } from '#server/transactions';
import { runRules } from '#server/transactions/transaction-rules';
import { undoable } from '#server/undo';
import { q } from '#shared/query';
import { uncategorizedTransactions } from '#shared/uncategorized';
import type { TransactionEntity } from '#types/models';

export type CategorySuggestion = {
  transaction: TransactionEntity;
  category: TransactionEntity['category'] | null;
};

// A transaction and the category to give it; `null` leaves it as it is.
export type CategoryChoice = {
  id: TransactionEntity['id'];
  category: string | null;
};

export type AppliedCategory = {
  id: TransactionEntity['id'];
  category: string;
};

export type WelcomeBackHandlers = {
  'welcome-back-suggestions': typeof suggestCategories;
  'welcome-back-accept': typeof acceptCategories;
  'welcome-back-undo': typeof undoAccept;
};

export const app = createApp<WelcomeBackHandlers>();
app.method('welcome-back-suggestions', suggestCategories);
// One batch update, so Ctrl/Cmd+Z undoes the whole batch in one step.
app.method('welcome-back-accept', mutator(undoable(acceptCategories)));
app.method('welcome-back-undo', mutator(undoable(undoAccept)));

// Suggests a category for every transaction that needs one. Rules win;
// otherwise the payee's most recent category; otherwise none. Nothing is
// saved.
export async function suggestCategories(): Promise<CategorySuggestion[]> {
  const { data: transactions }: { data: TransactionEntity[] } = await aqlQuery(
    uncategorizedTransactions().select('*'),
  );

  const recentByPayee = new Map<string, string | null>();
  const suggestions: CategorySuggestion[] = [];
  for (const transaction of transactions) {
    const withRules = await runRules({ ...transaction });
    let category: string | null = withRules.category ?? null;

    if (!category && transaction.payee) {
      if (!recentByPayee.has(transaction.payee)) {
        recentByPayee.set(
          transaction.payee,
          await payeeMostRecentCategory(transaction.payee),
        );
      }
      category = recentByPayee.get(transaction.payee) ?? null;
    }

    suggestions.push({ transaction, category });
  }
  return suggestions;
}

async function payeeMostRecentCategory(payee: string): Promise<string | null> {
  const { data }: { data: Array<{ category: string }> } = await aqlQuery(
    q('transactions')
      .filter({ payee, category: { $ne: null } })
      .orderBy([{ date: 'desc' }, { sort_order: 'desc' }])
      .limit(1)
      .select('category'),
  );
  return data[0]?.category ?? null;
}

// Applies the rows that have a category, in one batch. Returns what it
// applied, so the batch can be undone later.
async function acceptCategories(
  choices: CategoryChoice[],
): Promise<AppliedCategory[]> {
  const applied = choices.filter(
    (choice): choice is AppliedCategory => choice.category !== null,
  );
  if (applied.length > 0) {
    await batchUpdateTransactions({ updated: applied });
  }
  return applied;
}

// `TransactionEntity` types `category` as never null, but the database
// stores "no category" as null, and that's what Undo writes back.
const NO_CATEGORY = null as unknown as TransactionEntity['category'];

// Reverts an Accept all batch: back to no category, but only where the
// transaction still has the category the batch gave it, so a change made
// since is kept.
async function undoAccept(applied: AppliedCategory[]): Promise<void> {
  if (applied.length === 0) {
    return;
  }
  const { data: current }: { data: AppliedCategory[] } = await aqlQuery(
    q('transactions')
      .filter({ id: { $oneof: applied.map(({ id }) => id) } })
      .options({ splits: 'all' })
      .select(['id', 'category']),
  );
  const categoryById = new Map(
    current.map(({ id, category }) => [id, category]),
  );
  const unchanged = applied.filter(
    ({ id, category }) => categoryById.get(id) === category,
  );
  if (unchanged.length > 0) {
    await batchUpdateTransactions({
      updated: unchanged.map(({ id }) => ({ id, category: NO_CATEGORY })),
    });
  }
}
