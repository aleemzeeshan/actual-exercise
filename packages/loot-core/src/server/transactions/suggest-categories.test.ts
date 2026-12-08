import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import type { TransactionEntity } from '#types/models';

import { suggestCategories } from './suggest-categories';
import { insertRule, loadRules, resetState } from './transaction-rules';

import { batchUpdateTransactions } from '.';

beforeEach(async () => {
  await global.emptyDatabase()();
  resetState();
  await loadMappings();
  await loadRules();

  await db.insertAccount({ id: 'checking', name: 'Checking' });
  await db.insertCategoryGroup({ id: 'expenses', name: 'Expenses' });
  for (const name of ['Groceries', 'Eating out', 'Household']) {
    await db.insertCategory({ id: name, name, cat_group: 'expenses' });
  }
});

let nextId = 0;

async function addTransactions(
  transactions: Array<Partial<TransactionEntity>>,
) {
  await batchUpdateTransactions({
    added: transactions.map(transaction => ({
      id: `t${++nextId}`,
      account: 'checking',
      amount: -1000,
      date: '2026-11-01',
      ...transaction,
    })) as TransactionEntity[],
  });
}

function suggestionsById(
  suggestions: Awaited<ReturnType<typeof suggestCategories>>,
) {
  return Object.fromEntries(
    suggestions.map(suggestion => [
      suggestion.id,
      suggestion.suggestedCategory,
    ]),
  );
}

describe('suggestCategories', () => {
  test("a matching rule's category beats the payee's history", async () => {
    const store = await db.insertPayee({ name: 'Corner store' });
    await insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: store }],
      actions: [
        { op: 'set', field: 'category', value: 'Household' },
        { op: 'set', field: 'notes', value: 'From a rule' },
      ],
    });
    await addTransactions([
      { payee: store, category: 'Groceries' },
      { payee: store, category: 'Groceries' },
      { id: 'new-visit', payee: store, date: '2026-12-01' },
    ]);

    const suggestions = await suggestCategories();

    expect(suggestionsById(suggestions)).toEqual({ 'new-visit': 'Household' });
  });

  test("suggests the payee's most common category", async () => {
    const store = await db.insertPayee({ name: 'Corner store' });
    await addTransactions([
      { payee: store, category: 'Groceries' },
      { payee: store, category: 'Groceries' },
      { payee: store, category: 'Household' },
      { id: 'new-visit', payee: store, date: '2026-12-01' },
    ]);

    const suggestions = await suggestCategories();

    expect(suggestionsById(suggestions)).toEqual({ 'new-visit': 'Groceries' });
  });

  test('breaks a tie with the most recently used category', async () => {
    // Two payees with opposite winners, so the result can't come from the
    // order the categories happen to be read in.
    const cafe = await db.insertPayee({ name: 'Cafe' });
    const market = await db.insertPayee({ name: 'Market' });
    await addTransactions([
      { payee: cafe, category: 'Eating out', date: '2026-10-20' },
      { payee: cafe, category: 'Household', date: '2026-11-05' },
      { payee: cafe, category: 'Eating out', date: '2026-10-01' },
      { payee: cafe, category: 'Household', date: '2026-09-01' },
      { id: 'cafe-visit', payee: cafe, date: '2026-12-01' },
      { payee: market, category: 'Household', date: '2026-10-20' },
      { payee: market, category: 'Eating out', date: '2026-11-05' },
      { payee: market, category: 'Household', date: '2026-10-01' },
      { payee: market, category: 'Eating out', date: '2026-09-01' },
      { id: 'market-visit', payee: market, date: '2026-12-01' },
    ]);

    const suggestions = await suggestCategories();

    expect(suggestionsById(suggestions)).toEqual({
      'cafe-visit': 'Household',
      'market-visit': 'Eating out',
    });
  });

  test('suggests nothing for a payee without history or a matching rule', async () => {
    const newShop = await db.insertPayee({ name: 'New shop' });
    const regular = await db.insertPayee({ name: 'Regular' });
    await addTransactions([
      { payee: regular, category: 'Groceries' },
      { id: 'first-visit', payee: newShop, date: '2026-12-01' },
      { id: 'no-payee', date: '2026-12-02' },
    ]);

    const suggestions = await suggestCategories();

    expect(suggestionsById(suggestions)).toEqual({
      'first-visit': null,
      'no-payee': null,
    });
  });

  test('reads the history of every payee in one grouped query', async () => {
    const payees = await Promise.all(
      ['Bakery', 'Butcher', 'Florist'].map(name => db.insertPayee({ name })),
    );
    await addTransactions(
      payees.flatMap((payee, i) => [
        { payee, category: ['Groceries', 'Eating out', 'Household'][i] },
        { id: `${payee}-visit-1`, payee, date: '2026-12-01' },
        { id: `${payee}-visit-2`, payee, date: '2026-12-02' },
      ]),
    );
    const allSpy = vi.spyOn(db, 'all');

    const suggestions = await suggestCategories();

    const groupedQueries = allSpy.mock.calls.filter(([sql]) =>
      /\bGROUP BY\b/i.test(sql),
    );
    allSpy.mockRestore();
    expect(groupedQueries).toHaveLength(1);
    expect(suggestionsById(suggestions)).toEqual({
      [`${payees[0]}-visit-1`]: 'Groceries',
      [`${payees[0]}-visit-2`]: 'Groceries',
      [`${payees[1]}-visit-1`]: 'Eating out',
      [`${payees[1]}-visit-2`]: 'Eating out',
      [`${payees[2]}-visit-1`]: 'Household',
      [`${payees[2]}-visit-2`]: 'Household',
    });
  });

  test('ignores transfers and split parents in the history', async () => {
    await db.insertPayee({ name: '', transfer_acct: 'checking' });
    await db.insertAccount({
      id: 'investment',
      name: 'Investment',
      offbudget: 1,
    });
    const investment = await db.insertPayee({
      name: '',
      transfer_acct: 'investment',
    });
    const store = await db.insertPayee({ name: 'Department store' });
    // Transfers to an off-budget account keep their category.
    await addTransactions([
      { payee: investment, category: 'Household', date: '2026-10-01' },
      { payee: investment, category: 'Household', date: '2026-10-02' },
      { id: 'next-transfer', payee: investment, date: '2026-12-01' },
    ]);
    // Only the split lines count, not the parent that carries them.
    await addTransactions([
      { id: 'split', payee: store, is_parent: true, amount: -3000 },
      {
        id: 'split-line-1',
        parent_id: 'split',
        is_child: true,
        payee: store,
        category: 'Groceries',
        amount: -1000,
      },
      {
        id: 'split-line-2',
        parent_id: 'split',
        is_child: true,
        payee: store,
        category: 'Household',
        amount: -2000,
        date: '2026-10-01',
      },
      { payee: store, category: 'Household', date: '2026-09-01' },
      { payee: store, category: 'Groceries', date: '2026-09-02' },
      { id: 'next-store-visit', payee: store, date: '2026-12-01' },
    ]);
    await db.update('transactions', { id: 'split', category: 'Household' });

    const suggestions = await suggestCategories();

    expect(suggestionsById(suggestions)).toEqual({
      'next-transfer': null,
      'next-store-visit': 'Groceries',
    });
  });
});
