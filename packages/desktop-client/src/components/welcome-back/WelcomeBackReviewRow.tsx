import { useTranslation } from 'react-i18next';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { CategorySuggestion } from '@actual-app/core/server/transactions/suggest-categories';
import type { CategoryEntity } from '@actual-app/core/types/models';
import { format as formatDate, parseISO } from 'date-fns';

import { CategoryAutocomplete } from '#components/autocomplete/CategoryAutocomplete';
import { FinancialText } from '#components/FinancialText';
import { MobileSheetCategoryPicker } from '#components/mobile/MobileSheetCategoryPicker';
import { useCategories } from '#hooks/useCategories';
import { useDateFormat } from '#hooks/useDateFormat';
import { useFormat } from '#hooks/useFormat';
import { usePayeesById } from '#hooks/usePayees';

type WelcomeBackReviewRowProps = {
  transaction: CategorySuggestion;
  category: CategoryEntity['id'] | null;
  onCategoryChange: (category: CategoryEntity['id'] | null) => void;
};

/**
 * One uncategorized transaction in the Review modal: its date, payee and
 * amount, and the category it will get, which can be changed.
 */
export function WelcomeBackReviewRow({
  transaction,
  category,
  onCategoryChange,
}: WelcomeBackReviewRowProps) {
  const { t } = useTranslation();
  const { isNarrowWidth } = useResponsive();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const format = useFormat();
  const { data: payeesById } = usePayeesById();
  const {
    data: { grouped: categoryGroups, list: categories } = {
      grouped: [],
      list: [],
    },
  } = useCategories();

  const payeeName =
    (transaction.payee && payeesById?.[transaction.payee]?.name) || '';
  const date = formatDate(parseISO(transaction.date), dateFormat);
  const amount = (
    <FinancialText style={{ flexShrink: 0 }}>
      {format(transaction.amount, 'financial')}
    </FinancialText>
  );

  if (isNarrowWidth) {
    return (
      <View
        data-testid="welcome-back-review-row"
        role="listitem"
        style={{
          gap: 6,
          paddingBlock: 10,
          borderBottom: `1px solid ${theme.tableBorder}`,
        }}
      >
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Text style={{ flex: 1, ...styles.ellipsisText }}>{payeeName}</Text>
          {amount}
        </View>
        <Text style={{ color: theme.pageTextSubdued }}>{date}</Text>
        <MobileSheetCategoryPicker
          categoryGroups={categoryGroups}
          valueName={categories.find(c => c.id === category)?.name}
          onSelect={onCategoryChange}
        />
      </View>
    );
  }

  return (
    <View
      data-testid="welcome-back-review-row"
      role="listitem"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingBlock: 6,
        borderBottom: `1px solid ${theme.tableBorder}`,
      }}
    >
      <Text style={{ width: 90, flexShrink: 0 }}>{date}</Text>
      <Text style={{ flex: 1, minWidth: 0, ...styles.ellipsisText }}>
        {payeeName}
      </Text>
      {amount}
      <View style={{ width: 200, flexShrink: 0 }}>
        <CategoryAutocomplete
          value={category}
          showHiddenCategories
          inputProps={{
            'aria-label': t('Category'),
            placeholder: t('Select category...'),
          }}
          onSelect={onCategoryChange}
        />
      </View>
    </View>
  );
}
