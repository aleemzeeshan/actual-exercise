import { useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { useSheetValue } from '#hooks/useSheetValue';
import * as bindings from '#spreadsheet/bindings';

type UncategorizedSectionProps = {
  /** Opens the review flow. Until it is provided, Review is disabled. */
  onReview?: () => void;
  /** How many transactions the last "Accept all" categorized, if any. */
  categorizedCount?: number;
  /** Reverts the last "Accept all"; rejects if that fails. */
  onUndo?: () => Promise<void>;
};

/**
 * The Welcome back panel's count of transactions that need a category. It
 * uses the same live count as the titlebar badge, so it updates as soon as
 * a transaction gets categorized anywhere in the app.
 */
export function UncategorizedSection({
  onReview,
  categorizedCount,
  onUndo,
}: UncategorizedSectionProps) {
  const { t } = useTranslation();
  const count: number | null = useSheetValue(bindings.uncategorizedCount());
  const [isUndoing, setIsUndoing] = useState(false);
  const [hasUndoFailed, setHasUndoFailed] = useState(false);
  const sectionRef = useRef<HTMLDivElement>(null);

  if (count === null) {
    return null;
  }

  async function undo(onUndo: () => Promise<void>) {
    setIsUndoing(true);
    setHasUndoFailed(false);
    try {
      await onUndo();
      // Undo goes away once the batch is reverted. Keep focus here rather
      // than losing it to the page, so the next Tab reaches Review.
      sectionRef.current?.focus();
    } catch {
      setHasUndoFailed(true);
    } finally {
      setIsUndoing(false);
    }
  }

  return (
    <View
      ref={sectionRef}
      tabIndex={-1}
      style={{ gap: spacing.xs, outline: 'none' }}
    >
      {count <= 0 ? (
        <Text style={{ color: theme.pageTextLight }}>
          <Trans>All caught up: no transactions need a category.</Trans>
        </Text>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
          }}
        >
          <Text>
            {t('{{count}} transactions need a category', {
              count,
              defaultValue_one: '{{count}} transaction needs a category',
              defaultValue_other: '{{count}} transactions need a category',
            })}
          </Text>
          <Button
            isDisabled={!onReview}
            onPress={() => {
              // A new review starts a new batch, so the old Undo error no
              // longer applies
              setHasUndoFailed(false);
              onReview?.();
            }}
          >
            <Trans>Review</Trans>
          </Button>
        </View>
      )}
      {!!categorizedCount && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
            color: theme.pageTextLight,
          }}
        >
          <Text>
            {t('Categorized {{count}} transactions', {
              count: categorizedCount,
              defaultValue_one: 'Categorized {{count}} transaction',
              defaultValue_other: 'Categorized {{count}} transactions',
            })}
          </Text>
          {onUndo && (
            <>
              <Text aria-hidden>·</Text>
              <Button
                variant="bare"
                isDisabled={isUndoing}
                style={{ padding: 0, color: theme.pageTextLink }}
                onPress={() => void undo(onUndo)}
              >
                <Trans>Undo</Trans>
              </Button>
            </>
          )}
        </View>
      )}
      {hasUndoFailed && (
        <Text role="alert" style={{ color: theme.errorText }}>
          <Trans>Couldn't undo. Please try again.</Trans>
        </Text>
      )}
    </View>
  );
}
