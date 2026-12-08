import { useId, useState } from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import type {
  AppliedCategory,
  CategoryChoice,
} from '@actual-app/core/server/welcome-back/app';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';

import { useOverspentCategories } from '#hooks/useOverspentCategories';
import { useQuery } from '#hooks/useQuery';
import { useSheetValue } from '#hooks/useSheetValue';
import * as bindings from '#spreadsheet/bindings';

import { OverspentList } from './OverspentList';
import { WelcomeBackReview } from './WelcomeBackReview';

type WelcomeBackPanelProps = {
  onDismiss: () => void;
};

export function WelcomeBackPanel({ onDismiss }: WelcomeBackPanelProps) {
  const headingId = useId();
  const uncategorizedCount: number | null = useSheetValue(
    bindings.uncategorizedCount(),
  );
  const count = uncategorizedCount ?? 0;
  const { categories: overspentCategories, amountsByCategory } =
    useOverspentCategories({ month: monthUtils.currentMonth() });
  const isCaughtUp = count === 0 && overspentCategories.length === 0;
  const [isReviewing, setIsReviewing] = useState(false);
  // The last Accept all batch. Its Undo stays until Dismiss, as long as
  // part of the batch is still applied (Ctrl/Cmd+Z or an edit elsewhere
  // can revert it first).
  const [accepted, setAccepted] = useState<AppliedCategory[] | null>(null);
  const stillApplied = useStillApplied(accepted);

  async function onAcceptAll(choices: CategoryChoice[]) {
    setAccepted(await send('welcome-back-accept', choices));
    setIsReviewing(false);
  }

  async function onUndo() {
    await send('welcome-back-undo', stillApplied);
    setAccepted(null);
  }

  return (
    <section
      aria-labelledby={headingId}
      style={{
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        gap: 8,
        // Clears the titlebar, which floats over the top of the content.
        margin: '44px 20px 0',
        padding: '12px 16px',
        borderRadius: 4,
        border: `1px solid ${theme.tableBorder}`,
        backgroundColor: theme.tableBackground,
        color: theme.tableText,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <h2 id={headingId} style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
          <Trans>Welcome back</Trans>
        </h2>
        <Button variant="bare" onPress={onDismiss}>
          <Trans>Dismiss</Trans>
        </Button>
      </View>

      {stillApplied.length > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text>
            <Trans count={stillApplied.length}>
              Categorized {{ count: stillApplied.length }} transactions.
            </Trans>
          </Text>
          <Button onPress={() => void onUndo()}>
            <Trans>Undo</Trans>
          </Button>
        </View>
      )}

      {isCaughtUp && (
        <Text style={{ color: theme.pageTextSubdued }}>
          <Trans>You're all caught up.</Trans>
        </Text>
      )}

      {count > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text>
            <Trans count={count}>
              {{ count }} transactions need a category.
            </Trans>
          </Text>
          {!isReviewing && (
            <Button variant="primary" onPress={() => setIsReviewing(true)}>
              <Trans>Review</Trans>
            </Button>
          )}
        </View>
      )}

      {isReviewing && (
        <WelcomeBackReview onAcceptAll={choices => void onAcceptAll(choices)} />
      )}

      {overspentCategories.length > 0 && (
        <OverspentList
          categories={overspentCategories}
          amountsByCategory={amountsByCategory}
        />
      )}
    </section>
  );
}

// The part of an Accept all batch whose transactions still have the
// category the batch gave them, kept up to date as the data changes.
function useStillApplied(accepted: AppliedCategory[] | null) {
  const { data: current } = useQuery<AppliedCategory>(
    () =>
      accepted && accepted.length > 0
        ? q('transactions')
            .filter({ id: { $oneof: accepted.map(({ id }) => id) } })
            .options({ splits: 'all' })
            .select(['id', 'category'])
        : null,
    [accepted],
  );
  if (!accepted) {
    return [];
  }
  if (!current) {
    // Still loading: the batch was only just applied.
    return accepted;
  }
  const categoryById = new Map(
    current.map(({ id, category }) => [id, category]),
  );
  return accepted.filter(
    ({ id, category }) => categoryById.get(id) === category,
  );
}
