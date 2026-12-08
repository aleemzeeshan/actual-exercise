import { useResponsive } from '@actual-app/components/hooks/useResponsive';

import { pushModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { useWelcomeBack } from './useWelcomeBack';
import { WelcomeBackPanel } from './WelcomeBackPanel';

/**
 * The Welcome back panel in the desktop app shell, shown above every page
 * after 7 or more days away. Render it once, in `FinancesApp`.
 */
export function WelcomeBack() {
  const { isNarrowWidth } = useResponsive();
  const dispatch = useDispatch();
  const {
    isVisible,
    daysAway,
    dismiss,
    acceptedBatch,
    rememberAcceptedBatch,
    undoAcceptedBatch,
  } = useWelcomeBack();

  if (!isVisible || isNarrowWidth) {
    return null;
  }

  function openReview() {
    dispatch(
      pushModal({
        modal: {
          name: 'review-uncategorized',
          options: { onAccepted: rememberAcceptedBatch },
        },
      }),
    );
  }

  return (
    <WelcomeBackPanel
      daysAway={daysAway}
      onDismiss={dismiss}
      onReview={openReview}
      categorizedCount={acceptedBatch?.length}
      onUndo={undoAcceptedBatch}
    />
  );
}
