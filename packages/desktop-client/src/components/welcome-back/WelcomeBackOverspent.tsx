import { useId } from 'react';
import { Trans } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { View } from '@actual-app/components/view';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type { CategoryEntity } from '@actual-app/core/types/models';

import { Link } from '#components/common/Link';
import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';

const MAX_LISTED = 5;

type WelcomeBackOverspentProps = {
  categories: CategoryEntity[];
  amountsByCategory: Map<CategoryEntity['id'], IntegerAmount>;
};

/**
 * Overspent categories (from `useOverspentCategories`), in budget order,
 * with how much each is over. Lists the first few and says how many more there are.
 */
export function WelcomeBackOverspent({
  categories,
  amountsByCategory,
}: WelcomeBackOverspentProps) {
  const headingId = useId();
  const format = useFormat();
  const moreCount = categories.length - MAX_LISTED;

  if (categories.length === 0) {
    return null;
  }

  return (
    <View role="group" aria-labelledby={headingId} style={{ gap: 4 }}>
      <Text id={headingId} style={{ fontWeight: 600 }}>
        <Trans>Overspent this month</Trans>
      </Text>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {categories.slice(0, MAX_LISTED).map(category => (
          <li
            key={category.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <Text data-testid="welcome-back-overspent-name">
              {category.name}
            </Text>
            <FinancialText data-testid="welcome-back-overspent-amount">
              {format(-(amountsByCategory.get(category.id) ?? 0), 'financial')}
            </FinancialText>
          </li>
        ))}
      </ul>
      {moreCount > 0 && (
        <Text data-testid="welcome-back-overspent-more">
          <Trans count={moreCount}>and {{ count: moreCount }} more</Trans>
        </Text>
      )}
      <Link variant="internal" to="/budget">
        <Trans>Go to budget</Trans>
      </Link>
    </View>
  );
}
