import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { currentMonth, sheetForMonth } from '@actual-app/core/shared/months';

import { FinancialText } from '#components/FinancialText';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { useOverspentCategories } from '#hooks/useOverspentCategories';
import { SheetNameProvider } from '#hooks/useSheetName';
import { useSheetValue } from '#hooks/useSheetValue';
import { envelopeBudget } from '#spreadsheet/bindings';

/**
 * Categories overspent in the current calendar month, using the same rules
 * as the rest of the app (income and rollover categories excluded).
 */
export function OverspentSection() {
  const month = currentMonth();

  return (
    <SheetNameProvider name={sheetForMonth(month)}>
      <OverspentList month={month} />
    </SheetNameProvider>
  );
}

type OverspentListProps = {
  month: string;
};

function OverspentList({ month }: OverspentListProps) {
  const { categories, amountsByCategory } = useOverspentCategories({ month });
  // The overspent list is empty until the month's figures load. Only claim
  // "nothing is overspent" once they have, so it never flashes up wrongly.
  // `total-spent` has the same name in envelope and tracking budgets.
  const { isSuccess: hasCategories } = useCategories();
  const totalSpent = useSheetValue<'envelope-budget', 'total-spent'>(
    envelopeBudget.totalSpent,
  );
  const isLoaded = hasCategories && totalSpent !== null;
  const format = useFormat();
  const navigate = useNavigate();
  const [, setBudgetStartMonth] = useLocalPref('budget.startMonth');

  const goToBudget = () => {
    setBudgetStartMonth(month);
    navigate('/budget');
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <h3
        id="welcome-back-overspent-heading"
        style={{ margin: 0, fontSize: 13, fontWeight: 600 }}
      >
        <Trans>Overspent this month</Trans>
      </h3>
      {categories.length > 0 ? (
        <ul
          aria-labelledby="welcome-back-overspent-heading"
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'flex',
            flexWrap: 'wrap',
            gap: `${spacing.xs}px ${spacing.xl}px`,
          }}
        >
          {categories.map(category => (
            <li
              key={category.id}
              aria-label={category.name}
              style={{ display: 'flex', gap: spacing.sm }}
            >
              <Text>{category.name}</Text>
              <FinancialText style={{ color: theme.errorText }}>
                {format(amountsByCategory.get(category.id) ?? 0, 'financial')}
              </FinancialText>
            </li>
          ))}
        </ul>
      ) : (
        isLoaded && (
          <Text style={{ color: theme.pageTextSubdued }}>
            <Trans>Nothing is overspent this month.</Trans>
          </Text>
        )
      )}
      <View style={{ flexDirection: 'row' }}>
        <Button variant="normal" onPress={goToBudget}>
          <Trans>Go to budget</Trans>
        </Button>
      </View>
    </View>
  );
}
