import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { listen, send } from '@actual-app/core/platform/client/connection';

import { useSheetValue } from '#hooks/useSheetValue';
import { pushModal } from '#modals/modalsSlice';
import { addNotification } from '#notifications/notificationsSlice';
import { useDispatch } from '#redux';
import * as bindings from '#spreadsheet/bindings';
import { undo } from '#undo';

/**
 * How many transactions still need a category, with a Review button that
 * categorizes them in one batch. Uses the same live count as the top bar,
 * so the two numbers always agree.
 */
export function UncategorizedSection() {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const count: number | null = useSheetValue(bindings.uncategorizedCount());
  const [acceptedBatch, setAcceptedBatch] = useState<AcceptedBatch | null>(
    null,
  );

  // Any undo or redo (Cmd/Ctrl+Z included) changes what Undo would revert,
  // so the batch's Undo button no longer applies.
  useEffect(() => listen('undo-event', () => setAcceptedBatch(null)), []);

  if (count === null) {
    return null;
  }

  const review = () => {
    setAcceptedBatch(null);
    dispatch(
      pushModal({
        modal: {
          name: 'review-uncategorized',
          options: { onCategorized: setAcceptedBatch },
        },
      }),
    );
  };

  const undoBatch = async () => {
    if (acceptedBatch === null) {
      return;
    }
    setAcceptedBatch(null);
    // Undo reverts whatever changed last. Only use it while that is still
    // the batch; otherwise it would undo the user's later edit instead.
    const latestUndoId = await send('undo-latest-id');
    if (
      acceptedBatch.undoId !== null &&
      latestUndoId === acceptedBatch.undoId
    ) {
      undo();
      return;
    }
    dispatch(
      addNotification({
        notification: {
          type: 'message',
          message: t(
            "The categorized transactions can't be undone here because other changes were made after them. Change their categories in the transaction list instead.",
          ),
        },
      }),
    );
  };

  return (
    <View style={{ gap: spacing.sm }}>
      {acceptedBatch !== null && (
        <output
          style={{
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
          }}
        >
          <Text>
            {acceptedBatch.categorized === 1 ? (
              <Trans>Categorized 1 transaction</Trans>
            ) : (
              <Trans count={acceptedBatch.categorized}>
                Categorized {{ count: acceptedBatch.categorized }} transactions
              </Trans>
            )}
          </Text>
          <Button variant="normal" onPress={() => void undoBatch()}>
            <Trans>Undo</Trans>
          </Button>
        </output>
      )}
      {count <= 0 ? (
        <Text
          data-testid="welcome-back-uncategorized"
          style={{ color: theme.pageTextSubdued }}
        >
          <Trans>All caught up: every transaction has a category.</Trans>
        </Text>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
          }}
        >
          <Text data-testid="welcome-back-uncategorized">
            {count === 1 ? (
              <Trans>1 transaction needs a category</Trans>
            ) : (
              <Trans count={count}>
                {{ count }} transactions need a category
              </Trans>
            )}
          </Text>
          <Button variant="primary" onPress={review}>
            <Trans>Review</Trans>
          </Button>
        </View>
      )}
    </View>
  );
}

type AcceptedBatch = {
  categorized: number;
  /** The undo step that reverts the batch, from `undo-latest-id`. */
  undoId: number | null;
};
