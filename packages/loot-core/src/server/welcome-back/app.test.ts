import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import {
  insertRule,
  loadRules,
  resetState,
} from '#server/transactions/transaction-rules';
import * as transfer from '#server/transactions/transfer';
import { undo } from '#server/undo';

import { app, suggestCategories } from './app';

beforeEach(async () => {
  await global.emptyDatabase()();
  resetState();
  await loadMappings();
  await loadRules();
});

async function addTransaction(transaction: {
  account: string;
  amount: number;
  payee: string;
  date: string;
  category?: string;
}) {
  const id = await db.insertTransaction(transaction);
  await transfer.onInsert({ ...transaction, id });
  return id;
}

async function transferPayee(accountId: string) {
  const payee = await db.first<db.DbPayee>(
    'SELECT * FROM payees WHERE transfer_acct = ?',
    [accountId],
  );
  if (!payee) {
    throw new Error(`No transfer payee for account ${accountId}`);
  }
  return payee.id;
}

async function setUpBudget() {
  await db.insertCategoryGroup({ id: 'group', name: 'Group' });
  for (const name of ['Food', 'Restaurants', 'Bills']) {
    await db.insertCategory({
      id: name.toLowerCase(),
      name,
      cat_group: 'group',
    });
  }
  await db.insertAccount({ id: 'checking', name: 'Checking' });
  const cafe = await db.insertPayee({ name: 'Corner Cafe' });
  const power = await db.insertPayee({ name: 'Power Co' });

  // Power Co was last categorized as Food, but a rule says Bills.
  await addTransaction({
    account: 'checking',
    amount: -4000,
    payee: power,
    date: '2026-11-01',
    category: 'food',
  });
  await insertRule({
    stage: null,
    conditionsOp: 'and',
    conditions: [{ op: 'is', field: 'payee', value: power }],
    actions: [{ op: 'set', field: 'category', value: 'bills' }],
  });

  return { cafe, power };
}

async function suggestionFor(transactionId: string) {
  const suggestions = await suggestCategories();
  return suggestions.find(s => s.transaction.id === transactionId)?.category;
}

describe('suggestCategories', () => {
  it("uses a rule's category over the payee's most recent one", async () => {
    const { power } = await setUpBudget();
    const bill = await addTransaction({
      account: 'checking',
      amount: -4500,
      payee: power,
      date: '2026-12-01',
    });

    expect(await suggestionFor(bill)).toBe('bills');
  });

  it("uses the payee's most recent category, not its most common", async () => {
    const { cafe } = await setUpBudget();
    // Inserted newest first, so insert order can't stand in for date order.
    await addTransaction({
      account: 'checking',
      amount: -1500,
      payee: cafe,
      date: '2026-11-20',
      category: 'restaurants',
    });
    for (const date of ['2026-10-01', '2026-10-15']) {
      await addTransaction({
        account: 'checking',
        amount: -900,
        payee: cafe,
        date,
        category: 'food',
      });
    }
    const coffee = await addTransaction({
      account: 'checking',
      amount: -450,
      payee: cafe,
      date: '2026-12-02',
    });

    expect(await suggestionFor(coffee)).toBe('restaurants');
  });

  it('suggests nothing for a payee with no history and no rule', async () => {
    await setUpBudget();
    const newShop = await db.insertPayee({ name: 'New Shop' });
    const purchase = await addTransaction({
      account: 'checking',
      amount: -300,
      payee: newShop,
      date: '2026-12-03',
    });

    expect(await suggestionFor(purchase)).toBeNull();
  });

  it('includes only transactions that need a category', async () => {
    const { cafe } = await setUpBudget();
    await db.insertAccount({ id: 'savings', name: 'Savings' });
    for (const account of ['checking', 'savings']) {
      await db.insertPayee({ name: '', transfer_acct: account });
    }

    const coffee = await addTransaction({
      account: 'checking',
      amount: -450,
      payee: cafe,
      date: '2026-12-02',
    });
    // An on-budget transfer can't take a category.
    await addTransaction({
      account: 'checking',
      amount: -5000,
      payee: await transferPayee('savings'),
      date: '2026-12-02',
    });
    // A split parent doesn't need one; its uncategorized line does.
    const parent = await db.insertTransaction({
      account: 'checking',
      amount: -2000,
      payee: cafe,
      date: '2026-12-04',
      is_parent: true,
    });
    const line = await db.insertTransaction({
      account: 'checking',
      amount: -2000,
      payee: cafe,
      date: '2026-12-04',
      is_child: true,
      parent_id: parent,
    });

    const ids = (await suggestCategories()).map(s => s.transaction.id);
    expect(ids.sort()).toEqual([coffee, line].sort());
  });

  it('saves nothing', async () => {
    const { power } = await setUpBudget();
    const bill = await addTransaction({
      account: 'checking',
      amount: -4500,
      payee: power,
      date: '2026-12-01',
    });

    await suggestCategories();

    const saved = await db.getTransaction(bill);
    expect(saved?.category).toBeNull();
  });
});

describe('welcome-back-accept', () => {
  async function addUncategorized(payee: string, date: string) {
    return addTransaction({ account: 'checking', amount: -100, payee, date });
  }

  async function categoryOf(id: string) {
    return (await db.getTransaction(id))?.category ?? null;
  }

  it('applies every row with a category and leaves empty rows alone', async () => {
    const { cafe, power } = await setUpBudget();
    const coffee = await addUncategorized(cafe, '2026-12-02');
    const bill = await addUncategorized(power, '2026-12-03');
    const unknown = await addUncategorized(cafe, '2026-12-04');

    await app.handlers['welcome-back-accept']([
      { id: coffee, category: 'restaurants' },
      { id: bill, category: 'bills' },
      { id: unknown, category: null },
    ]);

    expect(await categoryOf(coffee)).toBe('restaurants');
    expect(await categoryOf(bill)).toBe('bills');
    expect(await categoryOf(unknown)).toBeNull();
  });

  it('is one undo step, so Ctrl/Cmd+Z reverts the whole batch', async () => {
    const { cafe, power } = await setUpBudget();
    const coffee = await addUncategorized(cafe, '2026-12-02');
    const bill = await addUncategorized(power, '2026-12-03');

    await app.handlers['welcome-back-accept']([
      { id: coffee, category: 'restaurants' },
      { id: bill, category: 'bills' },
    ]);
    await undo();

    expect(await categoryOf(coffee)).toBeNull();
    expect(await categoryOf(bill)).toBeNull();
  });

  it('Undo puts every transaction in the batch back to no category', async () => {
    const { cafe, power } = await setUpBudget();
    const coffee = await addUncategorized(cafe, '2026-12-02');
    const bill = await addUncategorized(power, '2026-12-03');

    const applied = await app.handlers['welcome-back-accept']([
      { id: coffee, category: 'restaurants' },
      { id: bill, category: 'bills' },
    ]);
    await app.handlers['welcome-back-undo'](applied);

    expect(await categoryOf(coffee)).toBeNull();
    expect(await categoryOf(bill)).toBeNull();
  });

  it('Undo leaves alone a transaction re-categorized since', async () => {
    const { cafe, power } = await setUpBudget();
    const coffee = await addUncategorized(cafe, '2026-12-02');
    const bill = await addUncategorized(power, '2026-12-03');

    const applied = await app.handlers['welcome-back-accept']([
      { id: coffee, category: 'restaurants' },
      { id: bill, category: 'bills' },
    ]);
    // Changed somewhere else after Accept all.
    await db.updateTransaction({ id: coffee, category: 'food' });
    await app.handlers['welcome-back-undo'](applied);

    expect(await categoryOf(coffee)).toBe('food');
    expect(await categoryOf(bill)).toBeNull();
  });
});
