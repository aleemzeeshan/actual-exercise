import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type {
  CategoryEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { useQuery } from '@tanstack/react-query';

import { MobileSheet } from '#components/mobile/MobileSheet';

import { buildAcceptAllBatch, buildUndoBatch } from './categoryBatches';
import type { CategoryBatch } from './categoryBatches';
import { WelcomeBackReviewRow } from './WelcomeBackReviewRow';

/**
 * Applies a batch as one update, learning nothing from it (so no rules are
 * created and it is a single step in the app's undo history).
 */
function sendBatch({ updated }: CategoryBatch) {
  return send('transactions-batch-update', {
    // The transaction type has no way to say "no category", but the server
    // clears a category set to null.
    updated: updated as unknown as Partial<TransactionEntity>[],
    learnCategories: false,
  });
}

/**
 * Lists every uncategorized transaction with a suggested category, which
 * can be changed before anything is applied.
 */
export function WelcomeBackReviewModal() {
  const { t } = useTranslation();
  const {
    data: suggestions,
    isPending,
    refetch,
  } = useQuery({
    queryKey: ['welcome-back', 'category-suggestions'],
    queryFn: () => send('transactions-suggest-categories'),
    // Uncategorized transactions change all the time; always ask afresh.
    gcTime: 0,
  });
  // Categories picked by hand, by transaction id, over the suggestions.
  const [chosenCategories, setChosenCategories] = useState<
    Record<string, CategoryEntity['id'] | null>
  >({});
  // The batch Accept all applied, kept only so it can be undone while this
  // modal is open.
  const [appliedBatch, setAppliedBatch] = useState<CategoryBatch | null>(null);
  const [isApplying, setIsApplying] = useState(false);

  const rows = (suggestions ?? []).map(transaction => ({
    transaction,
    category:
      transaction.id in chosenCategories
        ? chosenCategories[transaction.id]
        : transaction.suggestedCategory,
  }));
  const acceptAllBatch = buildAcceptAllBatch(
    rows.map(({ transaction, category }) => ({
      id: transaction.id,
      category,
    })),
  );

  const acceptAll = async () => {
    setIsApplying(true);
    try {
      await sendBatch(acceptAllBatch);
      setAppliedBatch(acceptAllBatch);
    } finally {
      setIsApplying(false);
    }
  };

  const undo = async () => {
    if (!appliedBatch) {
      return;
    }
    setIsApplying(true);
    try {
      await sendBatch(buildUndoBatch(appliedBatch));
      await refetch();
      setAppliedBatch(null);
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <MobileSheet
      name="welcome-back-review"
      title={t('Review uncategorized transactions')}
      isLoading={isPending}
    >
      {({ close }) =>
        appliedBatch ? (
          <View style={{ padding: 13, gap: 13 }}>
            <Text data-testid="welcome-back-categorized-summary">
              <Trans count={appliedBatch.updated.length}>
                Categorized {{ count: appliedBatch.updated.length }}{' '}
                transactions
              </Trans>
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button isDisabled={isApplying} onPress={undo}>
                <Trans>Undo</Trans>
              </Button>
              <Button variant="primary" onPress={close}>
                <Trans>Done</Trans>
              </Button>
            </View>
          </View>
        ) : (
          <>
            <View style={{ padding: 13, alignItems: 'flex-start' }}>
              <Button
                variant="primary"
                isDisabled={isApplying || acceptAllBatch.updated.length === 0}
                onPress={acceptAll}
              >
                <Trans>Accept all</Trans>
              </Button>
            </View>
            <View role="list" style={{ paddingInline: 13, paddingBottom: 13 }}>
              {rows.map(({ transaction, category }) => (
                <WelcomeBackReviewRow
                  key={transaction.id}
                  transaction={transaction}
                  category={category}
                  onCategoryChange={category =>
                    setChosenCategories(chosen => ({
                      ...chosen,
                      [transaction.id]: category,
                    }))
                  }
                />
              ))}
            </View>
          </>
        )
      }
    </MobileSheet>
  );
}
