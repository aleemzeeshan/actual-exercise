import { useId } from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { TITLEBAR_HEIGHT } from '#components/Titlebar';

import { OverspentSection } from './OverspentSection';
import { UncategorizedSection } from './UncategorizedSection';

type WelcomeBackPanelProps = {
  daysAway: number;
  onDismiss: () => void;
  onReview: () => void;
  /** How many transactions the last "Accept all" categorized, if any. */
  categorizedCount?: number;
  /** Reverts the last "Accept all"; rejects if that fails. */
  onUndo: () => Promise<void>;
};

export function WelcomeBackPanel({
  daysAway,
  onDismiss,
  onReview,
  categorizedCount,
  onUndo,
}: WelcomeBackPanelProps) {
  const headingId = useId();
  const count = daysAway;

  return (
    <section
      aria-labelledby={headingId}
      style={{
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        gap: spacing.md,
        // The page below brings its own top spacing.
        margin: `${TITLEBAR_HEIGHT}px ${spacing.lg}px 0`,
        padding: spacing.lg,
        backgroundColor: theme.cardBackground,
        color: theme.pageText,
        border: `1px solid ${theme.tableBorder}`,
        borderRadius: radius.sm,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: spacing.md,
        }}
      >
        <View style={{ gap: spacing.xs }}>
          <h2 id={headingId} style={{ ...styles.largeText, margin: 0 }}>
            <Trans>Welcome back</Trans>
          </h2>
          <Text style={{ color: theme.pageTextLight }}>
            <Trans count={count}>
              It's been {{ count }} days since your last visit.
            </Trans>
          </Text>
        </View>
        <Button variant="bare" onPress={onDismiss}>
          <Trans>Dismiss</Trans>
        </Button>
      </View>

      <UncategorizedSection
        onReview={onReview}
        categorizedCount={categorizedCount}
        onUndo={onUndo}
      />
      <OverspentSection />
    </section>
  );
}
