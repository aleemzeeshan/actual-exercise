import { useId } from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';

import { useOverspentCategories } from '#hooks/useOverspentCategories';
import { useSheetValue } from '#hooks/useSheetValue';
import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';
import * as bindings from '#spreadsheet/bindings';

import { WelcomeBackOverspent } from './WelcomeBackOverspent';

type WelcomeBackPanelProps = {
  onDismiss: () => void;
};

export function WelcomeBackPanel({ onDismiss }: WelcomeBackPanelProps) {
  const { isNarrowWidth } = useResponsive();
  const dispatch = useDispatch();
  const headingId = useId();
  const uncategorizedCount: number | null = useSheetValue(
    bindings.uncategorizedCount(),
  );
  const {
    categories: overspentCategories,
    amountsByCategory,
    isLoading: isLoadingOverspent,
  } = useOverspentCategories({ month: monthUtils.currentMonth() });
  const isAllCaughtUp =
    uncategorizedCount === 0 &&
    !isLoadingOverspent &&
    overspentCategories.length === 0;

  return (
    <section
      aria-labelledby={headingId}
      style={{
        position: 'fixed',
        zIndex: 1001,
        ...(isNarrowWidth
          ? {
              // Just below the mobile page header.
              top: 'calc(50px + env(safe-area-inset-top) + 8px)',
              left: 13,
              right: 13,
            }
          : {
              // Just below the title bar.
              top: 'calc(36px + env(safe-area-inset-top) + 8px)',
              right: 13,
              width: 360,
            }),
      }}
    >
      <View
        style={{
          gap: 8,
          padding: 14,
          borderRadius: 8,
          backgroundColor: theme.tooltipBackground,
          border: `1px solid ${theme.tooltipBorder}`,
          color: theme.tooltipText,
          ...styles.shadowLarge,
        }}
      >
        <Text id={headingId} style={{ ...styles.mediumText, fontWeight: 600 }}>
          <Trans>Welcome back</Trans>
        </Text>
        {uncategorizedCount !== null && uncategorizedCount > 0 && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <Text data-testid="welcome-back-uncategorized-count">
              <Trans count={uncategorizedCount}>
                {{ count: uncategorizedCount }} transactions need a category
              </Trans>
            </Text>
            <Button
              onPress={() =>
                dispatch(pushModal({ modal: { name: 'welcome-back-review' } }))
              }
            >
              <Trans>Review</Trans>
            </Button>
          </View>
        )}
        <WelcomeBackOverspent
          categories={overspentCategories}
          amountsByCategory={amountsByCategory}
        />
        {isAllCaughtUp && (
          <Text data-testid="welcome-back-all-caught-up">
            <Trans>You're all caught up.</Trans>
          </Text>
        )}
        <Button style={{ alignSelf: 'flex-end' }} onPress={onDismiss}>
          <Trans>Dismiss</Trans>
        </Button>
      </View>
    </section>
  );
}
