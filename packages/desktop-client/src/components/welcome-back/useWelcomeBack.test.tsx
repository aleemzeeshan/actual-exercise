import { StrictMode } from 'react';
import type { ReactNode } from 'react';

import { initServer } from '@actual-app/core/platform/client/connection';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestAppStore, TestProviders } from '#mocks';
import { setPrefs } from '#prefs/prefsSlice';

import { useWelcomeBack } from './useWelcomeBack';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

// `currentDay()` is fixed to 2017-01-01 in unit tests.
const TODAY = '2017-01-01';
const BUDGET_ID = 'test-budget';
const LAST_SEEN_KEY = `${BUDGET_ID}-welcomeBack.lastSeen`;

function renderWelcomeBack() {
  const store = createTestAppStore();
  store.dispatch(
    setPrefs({ local: { id: BUDGET_ID }, global: {}, synced: {} }),
  );

  // StrictMode renders and runs effects twice on mount, so this also checks
  // that the stored value is read before today is written over it.
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <StrictMode>
        <TestProviders store={store}>{children}</TestProviders>
      </StrictMode>
    );
  }
  return renderHook(() => useWelcomeBack(), { wrapper });
}

describe('useWelcomeBack', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('welcomes the user back after 7 days away, then records today', () => {
    localStorage.setItem(LAST_SEEN_KEY, JSON.stringify('2016-12-25'));

    const { result } = renderWelcomeBack();

    expect(result.current.isVisible).toBe(true);
    expect(result.current.daysAway).toBe(7);
    expect(localStorage.getItem(LAST_SEEN_KEY)).toBe(JSON.stringify(TODAY));
  });

  it('does not welcome the user on the first open, but records today', () => {
    const { result } = renderWelcomeBack();

    expect(result.current.isVisible).toBe(false);
    expect(localStorage.getItem(LAST_SEEN_KEY)).toBe(JSON.stringify(TODAY));
  });

  it('hides the panel on dismiss', () => {
    localStorage.setItem(LAST_SEEN_KEY, JSON.stringify('2016-12-25'));
    const { result } = renderWelcomeBack();

    act(() => result.current.dismiss());

    expect(result.current.isVisible).toBe(false);
  });

  it('remembers the batch Accept all applied until dismiss', () => {
    localStorage.setItem(LAST_SEEN_KEY, JSON.stringify('2016-12-25'));
    const { result } = renderWelcomeBack();
    expect(result.current.acceptedBatch).toBeNull();

    const batch = [
      { id: 'groceries', category: 'food', previousCategory: null },
    ];
    act(() => result.current.rememberAcceptedBatch(batch));
    expect(result.current.acceptedBatch).toEqual(batch);

    act(() => result.current.dismiss());
    expect(result.current.acceptedBatch).toBeNull();
  });

  describe('undo Accept all', () => {
    const batch = [
      { id: 'groceries', category: 'food', previousCategory: null },
      { id: 'hardware', category: 'home', previousCategory: null },
    ];

    function fakeServer({
      current,
      batchUpdate = () => Promise.resolve(),
    }: {
      /** The categories the transactions have now. */
      current: { id: string; category: string | null }[];
      /** Runs while the server applies the batch; throw to make it fail. */
      batchUpdate?: () => Promise<void>;
    }) {
      const sentBatches: unknown[] = [];
      initServer({
        query: async () => ({ data: current, dependencies: ['transactions'] }),
        'transactions-revert-categories': async args => {
          sentBatches.push(args);
          await batchUpdate();
        },
      });
      return { sentBatches };
    }

    function renderWithBatch() {
      localStorage.setItem(LAST_SEEN_KEY, JSON.stringify('2016-12-25'));
      const rendered = renderWelcomeBack();
      act(() => rendered.result.current.rememberAcceptedBatch(batch));
      return rendered;
    }

    it('reverts, in one batch, only the rows that still have the category we set, then forgets the batch', async () => {
      const { sentBatches } = fakeServer({
        current: [
          { id: 'groceries', category: 'food' },
          { id: 'hardware', category: 'tools' },
        ],
      });
      const { result } = renderWithBatch();

      await act(() => result.current.undoAcceptedBatch());

      expect(sentBatches).toEqual([
        { updated: [{ id: 'groceries', category: null }] },
      ]);
      expect(result.current.acceptedBatch).toBeNull();
    });

    it('sends nothing when every row changed since, and forgets the batch', async () => {
      const { sentBatches } = fakeServer({
        current: [
          { id: 'groceries', category: 'dining' },
          { id: 'hardware', category: null },
        ],
      });
      const { result } = renderWithBatch();

      await act(() => result.current.undoAcceptedBatch());

      expect(sentBatches).toEqual([]);
      expect(result.current.acceptedBatch).toBeNull();
    });

    it('keeps the batch so Undo can be tried again when it fails', async () => {
      fakeServer({
        current: [
          { id: 'groceries', category: 'food' },
          { id: 'hardware', category: 'home' },
        ],
        batchUpdate: async () => {
          throw new Error('database is locked');
        },
      });
      const { result } = renderWithBatch();

      await act(() =>
        expect(result.current.undoAcceptedBatch()).rejects.toThrow(
          'database is locked',
        ),
      );

      expect(result.current.acceptedBatch).toEqual(batch);
    });
  });
});
