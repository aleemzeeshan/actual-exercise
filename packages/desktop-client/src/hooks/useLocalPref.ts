import type { LocalPrefs } from '@actual-app/core/types/prefs';
import { useLocalStorage } from 'usehooks-ts';

import { useMetadataPref } from './useMetadataPref';

type SetLocalPrefAction<K extends keyof LocalPrefs> = (
  value: LocalPrefs[K],
) => void;

type UseLocalPrefOptions<K extends keyof LocalPrefs> = {
  /**
   * Reads the stored string. Defaults to `JSON.parse`, the format the pref
   * is written in; pass one to also accept values written by other tools.
   */
  deserializer?: (value: string) => LocalPrefs[K];
};

/**
 * Local preferences are scoped to a specific budget file.
 */
export function useLocalPref<K extends keyof LocalPrefs>(
  prefName: K,
  { deserializer = JSON.parse }: UseLocalPrefOptions<K> = {},
): [LocalPrefs[K], SetLocalPrefAction<K>, () => void] {
  const [budgetId] = useMetadataPref('id');

  return useLocalStorage<LocalPrefs[K]>(`${budgetId}-${prefName}`, undefined, {
    deserializer,
    serializer: JSON.stringify,
  });
}
