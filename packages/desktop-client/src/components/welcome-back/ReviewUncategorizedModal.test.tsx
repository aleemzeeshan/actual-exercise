import {
  generateCategory,
  generateCategoryGroup,
} from '@actual-app/core/mocks';
import {
  initServer,
  serverPush,
} from '@actual-app/core/platform/client/connection';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SpreadsheetProvider } from '#hooks/useSpreadsheet';
import { createTestQueryClient, TestProviders } from '#mocks';

import type { AppliedCategorization } from './acceptAll';
import { ReviewUncategorizedModal } from './ReviewUncategorizedModal';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

const group = generateCategoryGroup('Usual Expenses');
const food = generateCategory('Food', group.id);
const general = generateCategory('General', group.id);
const bills = generateCategory('Bills', group.id);
const clothing = { ...generateCategory('Clothing', group.id), hidden: true };
const categoryGroups = [
  { ...group, categories: [food, general, bills, clothing] },
];

type Row = {
  id: string;
  date: string;
  amount: number;
  isChild: boolean;
  accountName: string;
  payeeName: string | null;
  transferAccountName: string | null;
};

function row(id: string, payeeName: string, amount: number): Row {
  return {
    id,
    date: '2017-01-01',
    amount,
    isChild: false,
    accountName: 'Bank of America',
    payeeName,
    transferAccountName: null,
  };
}

const kroger = row('kroger', 'Kroger', -1000);
const homeDepot = row('home-depot', 'Home Depot', -2500);

type Suggestion = {
  id: string;
  category: string | null;
  source: 'rule' | 'payee' | null;
};

function noSuggestions({ ids }: { ids: string[] }): Promise<Suggestion[]> {
  return Promise.resolve(ids.map(id => ({ id, category: null, source: null })));
}

function renderModal({
  rows,
  batchUpdate = () => Promise.resolve(),
  suggest = noSuggestions,
}: {
  rows: () => Row[];
  /** Runs while the server applies the batch; throw to make it fail. */
  batchUpdate?: () => Promise<void>;
  /** The server's category suggestions; throw to make it fail. */
  suggest?: (args: { ids: string[] }) => Promise<Suggestion[]>;
}) {
  const sentBatches: unknown[] = [];
  const suggestCalls: unknown[] = [];
  initServer({
    query: async () => ({ data: rows(), dependencies: ['transactions'] }),
    'get-categories': async () => ({
      grouped: categoryGroups,
      list: [food, general, bills, clothing],
    }),
    'transactions-suggest-categories': async args => {
      suggestCalls.push(args);
      return suggest(args as { ids: string[] });
    },
    'get-cell': async () => ({ name: 'test-cell', value: 0 }),
    'transactions-batch-update': async args => {
      sentBatches.push(args);
      await batchUpdate();
      return { added: [], updated: [], deleted: [], errors: [] };
    },
  });
  const onAccepted = vi.fn<(batch: readonly AppliedCategorization[]) => void>();
  render(
    <TestProviders queryClient={createTestQueryClient()}>
      <SpreadsheetProvider>
        <ReviewUncategorizedModal onAccepted={onAccepted} />
      </SpreadsheetProvider>
    </TestProviders>,
  );
  return { onAccepted, sentBatches, suggestCalls };
}

function picker(payee: RegExp) {
  return within(screen.getByRole('row', { name: payee })).getByRole('textbox');
}

async function pick(payee: RegExp, category: string) {
  await screen.findByRole('row', { name: payee });
  await userEvent.click(picker(payee));
  await userEvent.clear(picker(payee));
  await userEvent.keyboard(category);
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(picker(payee)).toHaveValue(category));
}

function pickFood(payee: RegExp) {
  return pick(payee, 'Food');
}

function acceptAllButton() {
  return screen.getByRole('button', { name: 'Accept all' });
}

describe('ReviewUncategorizedModal', () => {
  it('names each picker after its transaction', async () => {
    renderModal({ rows: () => [kroger, homeDepot] });

    expect(
      await screen.findByRole('textbox', {
        name: 'Category for Kroger, 01/01/2017, -10.00',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('textbox', {
        name: 'Category for Home Depot, 01/01/2017, -25.00',
      }),
    ).toBeInTheDocument();
  });

  it('shows an error, keeps the picks and remembers nothing when Accept all fails', async () => {
    const { onAccepted } = renderModal({
      rows: () => [kroger],
      batchUpdate: async () => {
        throw new Error('database is locked');
      },
    });
    await pickFood(/Kroger/);

    await userEvent.click(acceptAllButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't categorize the transactions. Please try again.",
    );
    expect(onAccepted).not.toHaveBeenCalled();
    expect(picker(/Kroger/)).toHaveValue('Food');
    expect(acceptAllButton()).toBeEnabled();
  });

  it('sends one batch when Accept all is pressed twice quickly', async () => {
    let finishBatch: (() => void) | undefined;
    const batchApplied = new Promise<void>(resolve => {
      finishBatch = resolve;
    });
    const { onAccepted, sentBatches } = renderModal({
      rows: () => [kroger],
      batchUpdate: () => batchApplied,
    });
    await pickFood(/Kroger/);

    await userEvent.dblClick(acceptAllButton());
    finishBatch?.();

    await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1));
    expect(sentBatches).toHaveLength(1);
  });

  it('applies picks only to rows that still need a category', async () => {
    let rows = [kroger, homeDepot];
    const { onAccepted, sentBatches } = renderModal({ rows: () => rows });
    await pickFood(/Kroger/);
    await pickFood(/Home Depot/);

    // Kroger gets categorized elsewhere while the modal is open
    rows = [homeDepot];
    serverPush('sync-event', { type: 'applied', tables: ['transactions'] });
    await waitFor(() =>
      expect(
        screen.queryByRole('row', { name: /Kroger/ }),
      ).not.toBeInTheDocument(),
    );

    await userEvent.click(acceptAllButton());

    await waitFor(() =>
      expect(onAccepted).toHaveBeenCalledWith([
        { id: homeDepot.id, category: food.id, previousCategory: null },
      ]),
    );
    expect(sentBatches).toEqual([
      {
        updated: [{ id: homeDepot.id, category: food.id }],
        learnCategories: false,
      },
    ]);
  });

  describe('suggestions', () => {
    const tesco = row('tesco', 'Tesco', -500);

    function suggestKrogerAndHomeDepot({ ids }: { ids: string[] }) {
      const known: Record<string, Suggestion> = {
        [kroger.id]: { id: kroger.id, category: bills.id, source: 'rule' },
        [homeDepot.id]: {
          id: homeDepot.id,
          category: general.id,
          source: 'payee',
        },
      };
      return Promise.resolve(
        ids.map(id => known[id] ?? { id, category: null, source: null }),
      );
    }

    function rowNamed(payee: RegExp) {
      return screen.getByRole('row', { name: payee });
    }

    it('asks once for the listed transactions and fills in the pickers with where each came from', async () => {
      const { suggestCalls } = renderModal({
        rows: () => [kroger, homeDepot, tesco],
        suggest: suggestKrogerAndHomeDepot,
      });

      await waitFor(() => expect(picker(/Kroger/)).toHaveValue('Bills'));
      expect(picker(/Home Depot/)).toHaveValue('General');
      expect(picker(/Tesco/)).toHaveValue('');
      expect(within(rowNamed(/Kroger/)).getByText('from rule')).toBeVisible();
      expect(
        within(rowNamed(/Home Depot/)).getByText('from payee history'),
      ).toBeVisible();
      expect(within(rowNamed(/Tesco/)).queryByText(/^from /)).toBeNull();
      expect(suggestCalls).toEqual([
        { ids: [kroger.id, homeDepot.id, tesco.id] },
      ]);
    });

    it('shows a suggestion in a hidden category, and Accept all applies it', async () => {
      const { sentBatches } = renderModal({
        rows: () => [kroger],
        suggest: ({ ids }) =>
          Promise.resolve(
            ids.map(id => ({ id, category: clothing.id, source: 'payee' })),
          ),
      });

      await waitFor(() => expect(picker(/Kroger/)).toHaveValue('Clothing'));
      expect(
        within(rowNamed(/Kroger/)).getByText('from payee history'),
      ).toBeVisible();
      await userEvent.click(acceptAllButton());
      await waitFor(() =>
        expect(sentBatches).toEqual([
          {
            updated: [{ id: kroger.id, category: clothing.id }],
            learnCategories: false,
          },
        ]),
      );
    });

    it("applies the user's change instead of the suggestion, and the untouched suggestions", async () => {
      const { onAccepted, sentBatches } = renderModal({
        rows: () => [kroger, homeDepot, tesco],
        suggest: suggestKrogerAndHomeDepot,
      });
      await waitFor(() => expect(picker(/Kroger/)).toHaveValue('Bills'));

      await pick(/Kroger/, 'Food');

      expect(within(rowNamed(/Kroger/)).queryByText('from rule')).toBeNull();
      await userEvent.click(acceptAllButton());
      await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1));
      expect(sentBatches).toEqual([
        {
          updated: [
            { id: kroger.id, category: food.id },
            { id: homeDepot.id, category: general.id },
          ],
          learnCategories: false,
        },
      ]);
    });

    it('leaves out a row whose suggestion the user cleared', async () => {
      const { sentBatches } = renderModal({
        rows: () => [kroger, homeDepot],
        suggest: suggestKrogerAndHomeDepot,
      });
      await waitFor(() => expect(picker(/Kroger/)).toHaveValue('Bills'));

      await userEvent.clear(picker(/Kroger/));
      await userEvent.tab();

      await waitFor(() => expect(picker(/Kroger/)).toHaveValue(''));
      expect(within(rowNamed(/Kroger/)).queryByText('from rule')).toBeNull();
      await userEvent.click(acceptAllButton());
      await waitFor(() =>
        expect(sentBatches).toEqual([
          {
            updated: [{ id: homeDepot.id, category: general.id }],
            learnCategories: false,
          },
        ]),
      );
    });

    it('keeps a pick made before the suggestions arrive', async () => {
      let answer: ((suggestions: Suggestion[]) => void) | undefined;
      const { sentBatches } = renderModal({
        rows: () => [kroger, homeDepot],
        suggest: () => new Promise(resolve => (answer = resolve)),
      });

      await pickFood(/Kroger/);
      answer?.([
        { id: kroger.id, category: bills.id, source: 'rule' },
        { id: homeDepot.id, category: general.id, source: 'payee' },
      ]);

      await waitFor(() => expect(picker(/Home Depot/)).toHaveValue('General'));
      expect(picker(/Kroger/)).toHaveValue('Food');
      expect(within(rowNamed(/Kroger/)).queryByText('from rule')).toBeNull();
      await userEvent.click(acceptAllButton());
      await waitFor(() =>
        expect(sentBatches).toEqual([
          {
            updated: [
              { id: kroger.id, category: food.id },
              { id: homeDepot.id, category: general.id },
            ],
            learnCategories: false,
          },
        ]),
      );
    });

    it('still works with empty pickers when suggestions fail', async () => {
      const { onAccepted } = renderModal({
        rows: () => [kroger],
        suggest: () => Promise.reject(new Error('database is locked')),
      });

      // The empty picker stops saying it's still looking
      await waitFor(() =>
        expect(picker(/Kroger/)).toHaveAttribute(
          'placeholder',
          'Select category...',
        ),
      );
      await pickFood(/Kroger/);
      expect(screen.queryByText(/^from /)).toBeNull();
      await userEvent.click(acceptAllButton());

      await waitFor(() =>
        expect(onAccepted).toHaveBeenCalledWith([
          { id: kroger.id, category: food.id, previousCategory: null },
        ]),
      );
    });
  });
});
