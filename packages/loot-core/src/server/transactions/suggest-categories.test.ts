import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';

import { suggestCategories } from './suggest-categories';
import { insertRule, loadRules, resetState } from './transaction-rules';

beforeEach(async () => {
  await global.emptyDatabase()();
  resetState();
  await loadMappings();
  await loadRules();
});

async function setUpBudget() {
  await db.insertCategoryGroup({ id: 'group1', name: 'group1', is_income: 0 });
  for (const [id, name] of [
    ['food', 'Food'],
    ['dining', 'Dining'],
    ['household', 'Household'],
  ]) {
    await db.insertCategory({ id, name, cat_group: 'group1', is_income: 0 });
  }
  await db.insertAccount({ id: 'checking', name: 'Checking' });
}

let day = 1;
async function addTransaction(fields: {
  payee: string | null;
  category?: string;
  id?: string;
  is_parent?: boolean;
  is_child?: boolean;
  parent_id?: string;
}) {
  return db.insertTransaction({
    account: 'checking',
    amount: -1000,
    date: `2026-11-${String(day++).padStart(2, '0')}`,
    ...fields,
  });
}

describe('suggestCategories', () => {
  test('prefers a category set by an existing rule over payee history', async () => {
    await setUpBudget();
    const grocer = await db.insertPayee({ name: 'Grocer' });
    for (let i = 0; i < 3; i++) {
      await addTransaction({ payee: grocer, category: 'food' });
    }
    await insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'is', field: 'payee', value: grocer }],
      actions: [{ op: 'set', field: 'category', value: 'household' }],
    });
    const id = await addTransaction({ payee: grocer });

    expect(await suggestCategories({ ids: [id] })).toEqual([
      { id, category: 'household', source: 'rule' },
    ]);
  });

  test("suggests the payee's usual category, even with several new uncategorized transactions", async () => {
    await setUpBudget();
    const cafe = await db.insertPayee({ name: 'Cafe' });
    for (let i = 0; i < 3; i++) {
      await addTransaction({ payee: cafe, category: 'dining' });
    }
    // Three newer, still uncategorized visits from the time away.
    const ids = [
      await addTransaction({ payee: cafe }),
      await addTransaction({ payee: cafe }),
      await addTransaction({ payee: cafe }),
    ];

    expect(await suggestCategories({ ids })).toEqual(
      ids.map(id => ({ id, category: 'dining', source: 'payee' })),
    );
  });

  test('makes no suggestion when the payee has too little history', async () => {
    await setUpBudget();
    const shop = await db.insertPayee({ name: 'Shop' });
    await addTransaction({ payee: shop, category: 'food' });
    await addTransaction({ payee: shop, category: 'food' });
    const id = await addTransaction({ payee: shop });
    const noPayee = await addTransaction({ payee: null });

    expect(await suggestCategories({ ids: [id, noPayee] })).toEqual([
      { id, category: null, source: null },
      { id: noPayee, category: null, source: null },
    ]);
  });

  test('suggests a category for an uncategorized split child', async () => {
    await setUpBudget();
    const cafe = await db.insertPayee({ name: 'Cafe' });
    for (let i = 0; i < 3; i++) {
      await addTransaction({ payee: cafe, category: 'dining' });
    }
    await addTransaction({ id: 'parent', payee: cafe, is_parent: true });
    const child = await addTransaction({
      id: 'child',
      payee: cafe,
      is_child: true,
      parent_id: 'parent',
    });

    expect(await suggestCategories({ ids: [child] })).toEqual([
      { id: child, category: 'dining', source: 'payee' },
    ]);
  });
});
