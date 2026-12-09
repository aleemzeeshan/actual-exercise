import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { useWelcomeBack } from '#hooks/useWelcomeBack';

import { OverspentSection } from './OverspentSection';
import { UncategorizedSection } from './UncategorizedSection';

// The titlebar floats over the top 36px of every desktop page, and each page
// pads itself by that much. The panel sits just below the titlebar, and the
// negative bottom margin swallows most of the page's own padding so the page
// content follows the panel with a small gap instead of a 36px hole.
const TITLEBAR_HEIGHT = 36;

/**
 * Decides on each budget open whether the user has been away long enough to
 * be greeted, and shows the "Welcome back" panel if so. Mount it once per
 * budget, keyed by budget id.
 *
 * The panel has no narrow (mobile) layout yet. On a narrow screen the visit
 * is not recorded either, so the greeting is still there next time the
 * budget is opened on a wide screen.
 */
export function WelcomeBack() {
  const { isNarrowWidth } = useResponsive();

  if (isNarrowWidth) {
    return null;
  }

  return <WideWelcomeBack />;
}

function WideWelcomeBack() {
  const { isVisible, dismiss } = useWelcomeBack();

  if (!isVisible) {
    return null;
  }

  return (
    <View
      style={{
        paddingTop: TITLEBAR_HEIGHT,
        marginBottom: spacing.sm - TITLEBAR_HEIGHT,
        paddingLeft: spacing.sm,
        paddingRight: spacing.sm,
      }}
    >
      <WelcomeBackPanel onDismiss={dismiss} />
    </View>
  );
}

type WelcomeBackPanelProps = {
  onDismiss: () => void;
};

function WelcomeBackPanel({ onDismiss }: WelcomeBackPanelProps) {
  const { t } = useTranslation();

  return (
    <section
      aria-labelledby="welcome-back-heading"
      data-testid="welcome-back-panel"
      style={{
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: theme.cardBackground,
        border: `1px solid ${theme.cardBorder}`,
        borderRadius: radius.sm,
        padding: spacing.lg,
        gap: spacing.md,
        color: theme.pageText,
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
          <h2
            id="welcome-back-heading"
            style={{ margin: 0, fontSize: 17, fontWeight: 600 }}
          >
            <Trans>Welcome back</Trans>
          </h2>
          <Text style={{ color: theme.pageTextSubdued }}>
            <Trans>Here's what changed while you were away.</Trans>
          </Text>
        </View>
        <Button
          variant="normal"
          aria-label={t('Dismiss welcome back panel')}
          onPress={onDismiss}
        >
          <Trans>Dismiss</Trans>
        </Button>
      </View>
      <UncategorizedSection />
      <OverspentSection />
    </section>
  );
}
