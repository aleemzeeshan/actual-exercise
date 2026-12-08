import { useEffect, useRef, useState } from 'react';

import { useResponsive } from '@actual-app/components/hooks/useResponsive';
import * as monthUtils from '@actual-app/core/shared/months';

import { useLocalPref } from '#hooks/useLocalPref';
import { useMetadataPref } from '#hooks/useMetadataPref';

import { shouldShowWelcomeBack } from './shouldShowWelcomeBack';
import { WelcomeBackPanel } from './WelcomeBackPanel';

// Mounted once per open budget (in `FinancesApp`), so the decision is made
// once per open, before today's date is stored as the last visit.
export function WelcomeBack() {
  const { isNarrowWidth } = useResponsive();
  const [budgetId] = useMetadataPref('id');
  const [lastSeen, setLastSeen] = useLocalPref('welcomeBack.lastSeen');
  const [isOpen, setIsOpen] = useState(false);
  const hasDecided = useRef(false);

  useEffect(() => {
    if (!budgetId || hasDecided.current) {
      return;
    }
    hasDecided.current = true;
    const today = monthUtils.currentDay();
    setIsOpen(shouldShowWelcomeBack(lastSeen, today));
    setLastSeen(today);
  }, [budgetId, lastSeen, setLastSeen]);

  if (!isOpen || isNarrowWidth) {
    return null;
  }

  return <WelcomeBackPanel onDismiss={() => setIsOpen(false)} />;
}
