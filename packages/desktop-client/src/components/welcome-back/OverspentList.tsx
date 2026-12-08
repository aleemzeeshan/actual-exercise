import { useId } from 'react';
import { Trans } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import type { IntegerAmount } from '@actual-app/core/shared/util';
import type { CategoryEntity } from '@actual-app/core/types/models';

import { FinancialText } from '#components/FinancialText';
import { PrivacyFilter } from '#components/PrivacyFilter';
import { useFormat } from '#hooks/useFormat';

type OverspentListProps = {
  categories: CategoryEntity[];
  amountsByCategory: Map<CategoryEntity['id'], IntegerAmount>;
};

export function OverspentList({
  categories,
  amountsByCategory,
}: OverspentListProps) {
  const labelId = useId();
  const format = useFormat();

  return (
    <div>
      <Text id={labelId} style={{ fontWeight: 600 }}>
        <Trans>Overspent this month</Trans>
      </Text>
      <ul
        aria-labelledby={labelId}
        style={{ margin: '4px 0 0', padding: 0, listStyle: 'none' }}
      >
        {categories.map(category => (
          <li
            key={category.id}
            style={{ display: 'flex', gap: 8, padding: '2px 0' }}
          >
            <Text>{category.name}</Text>
            <PrivacyFilter>
              <FinancialText style={{ color: theme.errorText }}>
                {format(amountsByCategory.get(category.id) ?? 0, 'financial')}
              </FinancialText>
            </PrivacyFilter>
          </li>
        ))}
      </ul>
    </div>
  );
}
