import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type {
  CategoryEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';
import { format as formatDate, parseISO } from 'date-fns';

import { CategoryAutocomplete } from '#components/autocomplete/CategoryAutocomplete';
import {
  Modal,
  ModalButtons,
  ModalCloseButton,
  ModalHeader,
} from '#components/common/Modal';
import { FinancialText } from '#components/FinancialText';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { useQuery } from '#hooks/useQuery';
import type { Modal as ModalType } from '#modals/modalsSlice';
import { uncategorizedTransactions } from '#queries';

import { buildAcceptAll } from './acceptAll';

/** A category suggested for a transaction, and where the suggestion came from. */
type CategorySuggestion = {
  category: CategoryEntity['id'];
  source: 'rule' | 'payee';
};

type ReviewUncategorizedModalProps = Extract<
  ModalType,
  { name: 'review-uncategorized' }
>['options'];

type UncategorizedRow = {
  id: TransactionEntity['id'];
  date: TransactionEntity['date'];
  amount: TransactionEntity['amount'];
  isChild: boolean;
  accountName: string;
  payeeName: string | null;
  transferAccountName: string | null;
};

const cellStyle: CSSProperties = {
  padding: `${spacing.xs}px ${spacing.sm}px`,
  borderBottom: `1px solid ${theme.tableBorder}`,
  textAlign: 'left',
  verticalAlign: 'middle',
};

const headerCellStyle: CSSProperties = {
  ...cellStyle,
  position: 'sticky',
  top: 0,
  zIndex: 1,
  fontWeight: 500,
  backgroundColor: theme.tableHeaderBackground,
  color: theme.tableHeaderText,
};

/**
 * Lists every uncategorized transaction (the ones the uncategorized count
 * counts, split lines included) with a category picker each. The pickers
 * start with the categories the server suggests, once it has, and say where
 * each came from. "Accept all" categorizes the rows that have a category in
 * one batch, without learning rules, and reports what it applied.
 */
export function ReviewUncategorizedModal({
  onAccepted,
}: ReviewUncategorizedModalProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const hintIdPrefix = useId();
  const format = useFormat();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const { data: rows, isLoading } = useQuery<UncategorizedRow>(
    () =>
      uncategorizedTransactions()
        .select([
          'id',
          'date',
          'amount',
          { isChild: 'is_child' },
          { accountName: 'account.name' },
          { payeeName: 'payee.name' },
          { transferAccountName: 'payee.transfer_acct.name' },
        ])
        .orderBy([{ date: 'desc' }, { sort_order: 'desc' }]),
    [],
  );
  // Null until the server has answered (or failed to)
  const [suggestions, setSuggestions] = useState<Record<
    TransactionEntity['id'],
    CategorySuggestion
  > | null>(null);
  // Categories the user picked or cleared, overriding any suggestion
  const [picks, setPicks] = useState<
    Record<TransactionEntity['id'], CategoryEntity['id'] | null>
  >({});
  const [isSaving, setIsSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  // Ask once, for the rows listed when the modal opens. The rows show
  // straight away, and their pickers fill in when the suggestions arrive.
  const hasAskedForSuggestions = useRef(false);
  useEffect(() => {
    if (!rows || hasAskedForSuggestions.current) {
      return;
    }
    hasAskedForSuggestions.current = true;
    void loadSuggestions(rows.map(row => row.id)).then(setSuggestions);
  }, [rows]);

  /** The suggestion a row's picker shows, unless the user picked or cleared. */
  function suggestionFor(id: TransactionEntity['id']) {
    return id in picks ? undefined : suggestions?.[id];
  }

  function categoryFor(id: TransactionEntity['id']) {
    return id in picks ? picks[id] : (suggestions?.[id]?.category ?? null);
  }

  const reviewed = (rows ?? []).map(row => ({
    id: row.id,
    category: categoryFor(row.id),
  }));
  const hasCategory = reviewed.some(row => row.category !== null);

  async function acceptAll(close: () => void) {
    const { update, applied } = buildAcceptAll(reviewed);
    setIsSaving(true);
    setHasFailed(false);
    try {
      await send('transactions-batch-update', update);
    } catch {
      // Nothing was applied: keep the picks so the user can try again
      setHasFailed(true);
      return;
    } finally {
      setIsSaving(false);
    }
    onAccepted(applied);
    close();
  }

  return (
    <Modal
      name="review-uncategorized"
      ariaLabelledBy={titleId}
      isLoading={isLoading}
      containerProps={{ style: { width: 'min(900px, 90vw)' } }}
    >
      {({ state }) => (
        <>
          <ModalHeader
            title={
              <span id={titleId}>
                <Trans>Review uncategorized transactions</Trans>
              </span>
            }
            rightContent={<ModalCloseButton onPress={() => state.close()} />}
          />
          {rows && rows.length === 0 ? (
            <Text style={{ color: theme.pageTextLight }}>
              <Trans>All caught up: no transactions need a category.</Trans>
            </Text>
          ) : (
            // No cap: a long list scrolls inside the modal
            <View style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th scope="col" style={headerCellStyle}>
                      <Trans>Date</Trans>
                    </th>
                    <th scope="col" style={headerCellStyle}>
                      <Trans>Account</Trans>
                    </th>
                    <th scope="col" style={headerCellStyle}>
                      <Trans>Payee</Trans>
                    </th>
                    <th
                      scope="col"
                      style={{ ...headerCellStyle, textAlign: 'right' }}
                    >
                      <Trans>Amount</Trans>
                    </th>
                    <th scope="col" style={{ ...headerCellStyle, width: 240 }}>
                      <Trans>Category</Trans>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(rows ?? []).map(row => {
                    const date = formatDate(parseISO(row.date), dateFormat);
                    const payee = row.transferAccountName || row.payeeName;
                    const amount = format(row.amount, 'financial');
                    const suggestion = suggestionFor(row.id);
                    const hintId = `${hintIdPrefix}-${row.id}`;
                    return (
                      <tr key={row.id}>
                        <td style={{ ...cellStyle, whiteSpace: 'nowrap' }}>
                          {date}
                        </td>
                        <td style={cellStyle}>{row.accountName}</td>
                        <td style={cellStyle}>
                          <View>
                            <Text>{payee}</Text>
                            {row.isChild && (
                              <Text
                                style={{
                                  ...styles.verySmallText,
                                  color: theme.pageTextSubdued,
                                }}
                              >
                                <Trans>Part of a split</Trans>
                              </Text>
                            )}
                          </View>
                        </td>
                        <td style={{ ...cellStyle, textAlign: 'right' }}>
                          <FinancialText>{amount}</FinancialText>
                        </td>
                        <td style={cellStyle}>
                          <CategoryAutocomplete
                            // Show the suggestion when it arrives, without
                            // starting the picker again, so one the user is
                            // typing in keeps its focus
                            updateOnValueChange
                            // A suggestion can be a hidden category, and the
                            // picker must show what Accept all applies
                            showHiddenCategories
                            value={categoryFor(row.id)}
                            inputProps={{
                              // Names the picker after its row, so screen
                              // readers can tell the pickers apart
                              'aria-label': t(
                                'Category for {{payee}}, {{date}}, {{amount}}',
                                { payee: payee || t('No payee'), date, amount },
                              ),
                              'aria-describedby': suggestion
                                ? hintId
                                : undefined,
                              // An empty picker means no suggestion only once
                              // the suggestions are in
                              placeholder: suggestions
                                ? t('Select category...')
                                : t('Finding a category...'),
                            }}
                            onSelect={(category: string | null) =>
                              setPicks(current => ({
                                ...current,
                                [row.id]: category || null,
                              }))
                            }
                          />
                          {suggestion && (
                            <Text
                              id={hintId}
                              style={{
                                ...styles.verySmallText,
                                color: theme.pageTextSubdued,
                              }}
                            >
                              {suggestion.source === 'rule' ? (
                                <Trans>from rule</Trans>
                              ) : (
                                <Trans>from payee history</Trans>
                              )}
                            </Text>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </View>
          )}
          {hasFailed && (
            <Text
              role="alert"
              style={{ color: theme.errorText, marginTop: spacing.sm }}
            >
              <Trans>
                Couldn't categorize the transactions. Please try again.
              </Trans>
            </Text>
          )}
          <ModalButtons>
            <Button
              style={{ marginRight: spacing.md }}
              onPress={() => state.close()}
            >
              <Trans>Cancel</Trans>
            </Button>
            <Button
              variant="primary"
              isDisabled={!hasCategory || isSaving}
              onPress={() => void acceptAll(() => state.close())}
            >
              <Trans>Accept all</Trans>
            </Button>
          </ModalButtons>
        </>
      )}
    </Modal>
  );
}

/**
 * Asks the server, in one call, for a category for each transaction. Gives
 * none when it fails: suggestions are a convenience, and without them the
 * pickers start empty and the user picks by hand.
 */
async function loadSuggestions(
  ids: Array<TransactionEntity['id']>,
): Promise<Record<TransactionEntity['id'], CategorySuggestion>> {
  const suggested: Record<TransactionEntity['id'], CategorySuggestion> = {};
  if (ids.length === 0) {
    return suggested;
  }
  try {
    const results = await send('transactions-suggest-categories', { ids });
    for (const { id, category, source } of results) {
      if (category && source) {
        suggested[id] = { category, source };
      }
    }
  } catch {
    return {};
  }
  return suggested;
}
