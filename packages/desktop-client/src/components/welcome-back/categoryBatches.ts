import type { TransactionEntity } from '@actual-app/core/types/models';

type CategoryUpdate = {
  id: TransactionEntity['id'];
  category: TransactionEntity['category'] | null;
};

export type CategoryBatch = { updated: CategoryUpdate[] };

/**
 * The batch that applies every row's category: rows without a category are
 * left out, and each update changes nothing but the category.
 */
export function buildAcceptAllBatch(
  rows: { id: TransactionEntity['id']; category: string | null }[],
): CategoryBatch {
  const updated: CategoryUpdate[] = [];
  for (const { id, category } of rows) {
    if (category) {
      updated.push({ id, category });
    }
  }
  return { updated };
}

/**
 * The batch that reverses an applied batch: the same transactions, each set
 * back to its previous category, which was none.
 */
export function buildUndoBatch(applied: CategoryBatch): CategoryBatch {
  return {
    updated: applied.updated.map(({ id }) => ({ id, category: null })),
  };
}
