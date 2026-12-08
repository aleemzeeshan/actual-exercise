import { useEffect, useEffectEvent, useState } from 'react';

import * as monthUtils from '@actual-app/core/shared/months';

import { useLocalPref } from '#hooks/useLocalPref';

import { parseLastSeen } from './parseLastSeen';
import { shouldShowWelcomeBack } from './shouldShowWelcomeBack';
import { WelcomeBackPanel } from './WelcomeBackPanel';

/**
 * Greets someone who opens the budget after 7 or more days away on this
 * device. Mount it once per budget open: it decides on mount, then records
 * today's visit.
 */
export function WelcomeBack() {
  const [lastSeen, setLastSeen] = useLocalPref('welcomeBack.lastSeen', {
    deserializer: parseLastSeen,
  });
  // Decided once, from the visit recorded before this one, so recording
  // today's visit below never flips it.
  const [isVisible, setIsVisible] = useState(() =>
    shouldShowWelcomeBack(lastSeen, monthUtils.currentDay()),
  );

  const recordVisit = useEffectEvent(() => {
    setLastSeen(monthUtils.currentDay());
  });
  useEffect(() => recordVisit(), []);

  if (!isVisible) {
    return null;
  }

  return <WelcomeBackPanel onDismiss={() => setIsVisible(false)} />;
}
