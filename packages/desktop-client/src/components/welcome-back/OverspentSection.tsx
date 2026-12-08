import { useId } from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { currentMonth } from '@actual-app/core/shared/months';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { useOverspentCategories } from '#hooks/useOverspentCategories';

// About five rows; more scroll within the list.
const OVERSPENT_LIST_MAX_HEIGHT = 140;

/**
 * The Welcome back panel's list of categories overspent this month, using the
 * app's existing definition of overspent (no income or rollover categories).
 * Each row opens the budget page at this month.
 */
export function OverspentSection() {
  const headingId = useId();
  const format = useFormat();
  const navigate = useNavigate();
  const [, setStartMonth] = useLocalPref('budget.startMonth');
  const month = currentMonth();
  const { categories, amountsByCategory, isLoading } = useOverspentCategories({
    month,
  });

  function openBudget() {
    setStartMonth(month);
    void navigate('/budget');
  }

  // Until every balance is in, an empty list could wrongly say "All caught
  // up", so show nothing yet.
  if (isLoading) {
    return null;
  }

  return (
    <section
      aria-labelledby={headingId}
      style={{ display: 'flex', flexDirection: 'column', gap: spacing.xs }}
    >
      <h3 id={headingId} style={{ margin: 0, fontSize: 'inherit' }}>
        <Trans>Overspent this month</Trans>
      </h3>
      {categories.length === 0 ? (
        <Text style={{ color: theme.pageTextLight }}>
          <Trans>All caught up: nothing is overspent this month.</Trans>
        </Text>
      ) : (
        // A long list scrolls inside the panel, so it never pushes the page
        // off screen.
        <View
          style={{
            alignItems: 'flex-start',
            maxHeight: OVERSPENT_LIST_MAX_HEIGHT,
            overflowY: 'auto',
            // Room for the rows' focus ring beside the scroll area's edges
            paddingInline: spacing.xxs,
            marginInline: -spacing.xxs,
          }}
        >
          {categories.map(category => (
            <Button
              key={category.id}
              variant="bare"
              onPress={openBudget}
              style={{
                flexShrink: 0,
                gap: spacing.md,
                justifyContent: 'flex-start',
              }}
            >
              <Text data-testid="category-name">{category.name}</Text>
              <FinancialText
                data-testid="amount"
                style={{ color: theme.errorText }}
              >
                {format(amountsByCategory.get(category.id) ?? 0, 'financial')}
              </FinancialText>
            </Button>
          ))}
        </View>
      )}
    </section>
  );
}
