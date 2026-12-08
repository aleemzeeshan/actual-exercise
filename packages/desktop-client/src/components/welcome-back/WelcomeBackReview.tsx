import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type {
  CategoryChoice,
  CategorySuggestion,
} from '@actual-app/core/server/welcome-back/app';
import * as monthUtils from '@actual-app/core/shared/months';

import { CategoryAutocomplete } from '#components/autocomplete/CategoryAutocomplete';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useCategories } from '#hooks/useCategories';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { usePayeesById } from '#hooks/usePayees';

const cellStyle = {
  padding: '4px 12px 4px 0',
  borderBottom: `1px solid ${theme.tableBorder}`,
  textAlign: 'left',
  fontWeight: 'inherit',
} satisfies CSSProperties;

type WelcomeBackReviewProps = {
  onAcceptAll: (choices: CategoryChoice[]) => void;
};

export function WelcomeBackReview({ onAcceptAll }: WelcomeBackReviewProps) {
  const { t } = useTranslation();
  const format = useFormat();
  const locale = useLocale();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const { data: payeesById = {} } = usePayeesById();
  const { data: { grouped: categoryGroups } = { grouped: [] } } =
    useCategories();
  const [rows, setRows] = useState<CategorySuggestion[] | null>(null);

  useEffect(() => {
    let isCurrent = true;
    void send('welcome-back-suggestions').then(suggestions => {
      if (isCurrent) {
        setRows(suggestions);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, []);

  if (rows === null) {
    return (
      <Text style={{ color: theme.pageTextSubdued }}>
        <Trans>Loading…</Trans>
      </Text>
    );
  }

  function setCategory(id: string, category: string | null) {
    setRows(
      current =>
        current?.map(row =>
          row.transaction.id === id ? { ...row, category } : row,
        ) ?? null,
    );
  }

  const hasChoices = rows.some(row => row.category);

  return (
    <View style={{ gap: 8 }}>
      <table
        aria-label={t('Transactions to categorize')}
        style={{ width: '100%', borderCollapse: 'collapse' }}
      >
        <thead>
          <tr style={{ color: theme.tableHeaderText }}>
            <th style={{ ...cellStyle, width: 110 }}>
              <Trans>Date</Trans>
            </th>
            <th style={cellStyle}>
              <Trans>Payee</Trans>
            </th>
            <th style={{ ...cellStyle, width: 110, textAlign: 'right' }}>
              <Trans>Amount</Trans>
            </th>
            <th style={{ ...cellStyle, width: 260 }}>
              <Trans>Category</Trans>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ transaction, category }) => {
            const payeeName =
              (transaction.payee && payeesById[transaction.payee]?.name) || '';
            return (
              <tr key={transaction.id}>
                <td style={cellStyle}>
                  {monthUtils.format(transaction.date, dateFormat, locale)}
                </td>
                <td style={cellStyle}>{payeeName}</td>
                <td
                  style={{ ...cellStyle, ...styles.tnum, textAlign: 'right' }}
                >
                  <PrivacyFilter>
                    {format(transaction.amount, 'financial')}
                  </PrivacyFilter>
                </td>
                <td style={cellStyle}>
                  <CategoryAutocomplete
                    categoryGroups={categoryGroups}
                    value={category ?? null}
                    showSplitOption={false}
                    inputProps={{
                      'aria-label': t('Category for {{payee}}', {
                        payee: payeeName,
                      }),
                      placeholder: t('Choose a category'),
                    }}
                    onSelect={id => setCategory(transaction.id, id || null)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Button
          variant="primary"
          isDisabled={!hasChoices}
          onPress={() =>
            onAcceptAll(
              rows.map(({ transaction, category }) => ({
                id: transaction.id,
                category: category ?? null,
              })),
            )
          }
        >
          <Trans>Accept all</Trans>
        </Button>
      </View>
    </View>
  );
}
