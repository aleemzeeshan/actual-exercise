import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import type { TransactionEntity } from '@actual-app/core/types/models';

import { CategoryAutocomplete } from '#components/autocomplete/CategoryAutocomplete';
import { Modal, ModalCloseButton, ModalHeader } from '#components/common/Modal';
import { FinancialText } from '#components/FinancialText';
import { useAccounts } from '#hooks/useAccounts';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { usePayeesById } from '#hooks/usePayees';
import { useSyncedPref } from '#hooks/useSyncedPref';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { addNotification } from '#notifications/notificationsSlice';
import { uncategorizedTransactions } from '#queries';
import { aqlQuery } from '#queries/aqlQuery';
import { useDispatch } from '#redux';

type ReviewRow = Pick<
  TransactionEntity,
  'id' | 'date' | 'amount' | 'payee' | 'account'
> & {
  category: string | null;
  suggestedBy: 'rule' | 'payee' | null;
};

/**
 * Lists every transaction that needs a category, each preselected with a
 * suggested category the user can change or clear.
 */
type ReviewUncategorizedModalProps = Extract<
  ModalType,
  { name: 'review-uncategorized' }
>['options'];

export function ReviewUncategorizedModal({
  onCategorized,
}: ReviewUncategorizedModalProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { rows, hasError } = useReviewRows();
  const [learnCategories = 'true'] = useSyncedPref('learn-categories');
  const [categoryOverrides, setCategoryOverrides] = useState<
    Map<string, string | null>
  >(new Map());

  const categoryFor = (row: ReviewRow) =>
    categoryOverrides.has(row.id)
      ? (categoryOverrides.get(row.id) ?? null)
      : row.category;

  const setCategory = (id: string, category: string | null) =>
    setCategoryOverrides(prev => new Map(prev).set(id, category));

  const acceptAll = async (close: () => void) => {
    const updated = (rows ?? []).flatMap(row => {
      const category = categoryFor(row);
      return category ? [{ id: row.id, category }] : [];
    });
    // Close first: undo reopens whatever modal was open when the change
    // was made, and undoing should land back on the panel, not here.
    close();
    if (updated.length === 0) {
      return;
    }
    // One batch update is one undo step, so a single Undo reverts it all.
    try {
      await send('transactions-batch-update', {
        updated,
        learnCategories: String(learnCategories) === 'true',
      });
    } catch {
      // Some categories may have been saved before the failure; the panel's
      // count is live, so it shows what is left.
      dispatch(
        addNotification({
          notification: {
            type: 'error',
            message: t(
              'Something went wrong while saving the categories. The count in the Welcome back panel shows how many transactions still need one.',
            ),
          },
        }),
      );
      return;
    }
    // Remember which undo step is the batch, so the panel's Undo can check
    // it is still the latest change before undoing.
    // Without it the panel's Undo explains instead of undoing.
    const undoId = await send('undo-latest-id').catch(() => null);
    onCategorized({ categorized: updated.length, undoId });
  };

  return (
    <Modal
      name="review-uncategorized"
      ariaLabelledBy="review-uncategorized-title"
      isLoading={rows === null && !hasError}
      containerProps={{ style: { width: 800, maxWidth: '90vw' } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={
              <span id="review-uncategorized-title">
                <Trans>Review uncategorized transactions</Trans>
              </span>
            }
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          {hasError && (
            <Text role="alert" style={{ color: theme.errorText }}>
              <Trans>
                The transactions could not be loaded. Close this window and try
                again.
              </Trans>
            </Text>
          )}
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              maxHeight: '60vh',
              overflowY: 'auto',
            }}
          >
            {rows?.map(row => (
              <ReviewRowItem
                key={row.id}
                row={row}
                category={categoryFor(row)}
                onCategoryChange={category => setCategory(row.id, category)}
              />
            ))}
          </ul>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'flex-end',
              gap: spacing.sm,
              marginTop: spacing.lg,
            }}
          >
            <Button onPress={() => state.close()}>
              <Trans>Cancel</Trans>
            </Button>
            <Button
              variant="primary"
              isDisabled={!rows?.some(row => categoryFor(row))}
              onPress={() => void acceptAll(() => state.close())}
            >
              <Trans>Accept all</Trans>
            </Button>
          </View>
        </>
      )}
    </Modal>
  );
}

function useReviewRows() {
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isCancelled = false;

    async function load() {
      const { data } = (await aqlQuery(
        uncategorizedTransactions()
          .options({ splits: 'inline' })
          .orderBy({ date: 'desc' })
          .select(['id', 'date', 'amount', 'payee', 'account']),
      )) as { data: Array<Omit<ReviewRow, 'category' | 'suggestedBy'>> };

      const suggestions = await send('transactions-suggest-categories', {
        ids: data.map(transaction => transaction.id),
      });
      const suggestionsById = new Map(suggestions.map(s => [s.id, s]));

      if (!isCancelled) {
        setRows(
          data.map(transaction => {
            const suggestion = suggestionsById.get(transaction.id);
            return {
              ...transaction,
              category: suggestion?.category ?? null,
              suggestedBy: suggestion?.source ?? null,
            };
          }),
        );
      }
    }

    load().catch(() => {
      if (!isCancelled) {
        setHasError(true);
      }
    });
    return () => {
      isCancelled = true;
    };
  }, []);

  return { rows, hasError };
}

type ReviewRowItemProps = {
  row: ReviewRow;
  category: string | null;
  onCategoryChange: (category: string | null) => void;
};

function ReviewRowItem({
  row,
  category,
  onCategoryChange,
}: ReviewRowItemProps) {
  const { t } = useTranslation();
  const { data: payeesById = {} } = usePayeesById();
  const { data: accounts = [] } = useAccounts();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const format = useFormat();

  const payeeName = (row.payee && payeesById[row.payee]?.name) || t('No payee');
  const accountName = accounts.find(a => a.id === row.account)?.name;
  const hint = suggestionHint(row, category, t);

  return (
    <li
      aria-label={payeeName}
      style={{
        display: 'grid',
        gridTemplateColumns: '90px 1fr 100px 220px',
        alignItems: 'center',
        gap: spacing.md,
        padding: `${spacing.sm}px 0`,
        borderBottom: `1px solid ${theme.tableBorder}`,
      }}
    >
      <Text>{monthUtils.format(row.date, dateFormat)}</Text>
      <View>
        <Text>{payeeName}</Text>
        <Text style={{ color: theme.pageTextSubdued, fontSize: 12 }}>
          {accountName}
        </Text>
      </View>
      <FinancialText style={{ textAlign: 'right' }}>
        {format(row.amount, 'financial')}
      </FinancialText>
      <View style={{ gap: spacing.xxs }}>
        <CategoryAutocomplete
          value={category}
          inputProps={{
            placeholder: t('No suggestion'),
            'aria-label': t('Category for {{payee}}', { payee: payeeName }),
          }}
          onSelect={id => onCategoryChange(id || null)}
        />
        {hint && (
          <Text style={{ color: theme.pageTextSubdued, fontSize: 12 }}>
            {hint}
          </Text>
        )}
      </View>
    </li>
  );
}

function suggestionHint(
  row: ReviewRow,
  category: string | null,
  t: (key: string) => string,
) {
  // An empty picker already reads "No suggestion" (its placeholder).
  if (category === null) {
    return null;
  }
  // Only explain where the category came from while it is still the
  // suggestion; once the user picks another one, there is nothing to explain.
  if (category !== row.category) {
    return null;
  }
  if (row.suggestedBy === 'rule') {
    return t('Suggested by a rule');
  }
  if (row.suggestedBy === 'payee') {
    return t('Suggested from past transactions');
  }
  return null;
}
