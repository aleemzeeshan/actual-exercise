import { beforeEach, describe, expect, it } from 'vitest';

import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import type { TransactionEntity } from '#types/models';

import { app } from './app';
import { insertRule, loadRules, resetState } from './transaction-rules';

describe('transactions-suggest-categories', () => {
  beforeEach(async () => {
    await global.emptyDatabase()();
    resetState();
    await loadMappings();
    await loadRules();
  });

  async function setUp() {
    const account = await db.insertAccount({
      id: 'checking',
      name: 'Checking',
    });
    const group = await db.insertCategoryGroup({ name: 'Expenses' });
    const [food, general, bills] = await Promise.all(
      ['Food', 'General', 'Bills'].map(name =>
        db.insertCategory({ name, cat_group: group }),
      ),
    );
    const kroger = await db.insertPayee({ name: 'Kroger' });
    const other = await db.insertPayee({ name: 'Home Depot' });
    return { account, food, general, bills, kroger, other };
  }

  let nextId = 0;
  async function addTransaction(
    fields: Partial<TransactionEntity> & Pick<TransactionEntity, 'account'>,
  ) {
    const id = fields.id ?? `t${nextId++}`;
    await db.insertTransaction({
      amount: -1000,
      date: '2017-01-01',
      ...fields,
      id,
    });
    return id;
  }

  function suggest(ids: Array<TransactionEntity['id']>) {
    return app.handlers['transactions-suggest-categories']({ ids });
  }

  it('suggests nothing without a matching rule or payee history', async () => {
    const { account, kroger } = await setUp();
    const id = await addTransaction({ account, payee: kroger });
    const noPayee = await addTransaction({ account });

    expect(await suggest([id, noPayee])).toEqual([
      { id, category: null, source: null },
      { id: noPayee, category: null, source: null },
    ]);
  });

  it("suggests the payee's most common past category", async () => {
    const { account, food, general, kroger } = await setUp();
    await addTransaction({
      account,
      payee: kroger,
      category: food,
      date: '2016-12-01',
    });
    await addTransaction({
      account,
      payee: kroger,
      category: food,
      date: '2016-12-02',
    });
    await addTransaction({
      account,
      payee: kroger,
      category: general,
      date: '2016-12-03',
    });
    const id = await addTransaction({ account, payee: kroger });

    expect(await suggest([id])).toEqual([
      { id, category: food, source: 'payee' },
    ]);
  });

  it('breaks a tie in favour of the most recently used category', async () => {
    const { account, food, general, kroger } = await setUp();
    // Two each; General was used last
    await addTransaction({
      account,
      payee: kroger,
      category: food,
      date: '2016-11-01',
    });
    await addTransaction({
      account,
      payee: kroger,
      category: general,
      date: '2016-11-15',
    });
    await addTransaction({
      account,
      payee: kroger,
      category: food,
      date: '2016-12-01',
    });
    await addTransaction({
      account,
      payee: kroger,
      category: general,
      date: '2016-12-20',
    });
    const id = await addTransaction({ account, payee: kroger });

    expect(await suggest([id])).toEqual([
      { id, category: general, source: 'payee' },
    ]);
  });

  it("ignores other payees' categories", async () => {
    const { account, food, general, kroger, other } = await setUp();
    await addTransaction({ account, payee: kroger, category: food });
    await addTransaction({ account, payee: other, category: general });
    await addTransaction({ account, payee: other, category: general });
    const id = await addTransaction({ account, payee: kroger });
    const otherId = await addTransaction({ account, payee: other });

    expect(await suggest([id, otherId])).toEqual([
      { id, category: food, source: 'payee' },
      { id: otherId, category: general, source: 'payee' },
    ]);
  });

  it('learns from split lines and suggests for them, but not from split parents or deleted transactions', async () => {
    const { account, food, general, bills, kroger } = await setUp();
    // A past split: its lines count as Kroger history
    await addTransaction({
      id: 'past',
      account,
      payee: kroger,
      amount: -3000,
      is_parent: true,
    });
    await addTransaction({
      account,
      payee: kroger,
      category: food,
      is_child: true,
      parent_id: 'past',
    });
    await addTransaction({
      account,
      payee: kroger,
      category: food,
      is_child: true,
      parent_id: 'past',
    });
    // Deleted transactions don't count, nor do lines of a deleted split
    await addTransaction({
      account,
      payee: kroger,
      category: general,
      tombstone: true,
    });
    await addTransaction({
      account,
      payee: kroger,
      category: general,
      tombstone: true,
    });
    await addTransaction({
      id: 'gone',
      account,
      payee: kroger,
      amount: -6000,
      is_parent: true,
      tombstone: true,
    });
    await addTransaction({
      account,
      payee: kroger,
      category: bills,
      is_child: true,
      parent_id: 'gone',
    });
    await addTransaction({
      account,
      payee: kroger,
      category: bills,
      is_child: true,
      parent_id: 'gone',
    });
    await addTransaction({
      account,
      payee: kroger,
      category: bills,
      is_child: true,
      parent_id: 'gone',
    });
    // An uncategorized line of a new split
    await addTransaction({
      id: 'new',
      account,
      payee: kroger,
      amount: -2500,
      is_parent: true,
    });
    await addTransaction({
      account,
      payee: kroger,
      category: general,
      amount: -1500,
      is_child: true,
      parent_id: 'new',
    });
    const line = await addTransaction({
      account,
      payee: kroger,
      is_child: true,
      parent_id: 'new',
    });

    expect(await suggest([line])).toEqual([
      { id: line, category: food, source: 'payee' },
    ]);
  });

  it("leaves a transaction's own category out of its payee history", async () => {
    const { account, food, general, kroger } = await setUp();
    await addTransaction({
      account,
      payee: kroger,
      category: food,
      date: '2016-12-01',
    });
    const id = await addTransaction({
      account,
      payee: kroger,
      category: general,
    });

    expect(await suggest([id])).toEqual([
      { id, category: food, source: 'payee' },
    ]);
  });

  it('prefers the category a rule sets over payee history', async () => {
    const { account, food, bills, kroger } = await setUp();
    await insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'contains', field: 'notes', value: 'electricity' }],
      actions: [{ op: 'set', field: 'category', value: bills }],
    });
    await addTransaction({ account, payee: kroger, category: food });
    await addTransaction({ account, payee: kroger, category: food });
    const ruled = await addTransaction({
      account,
      payee: kroger,
      notes: 'Electricity bill',
    });
    const unruled = await addTransaction({ account, payee: kroger });

    expect(await suggest([ruled, unruled])).toEqual([
      { id: ruled, category: bills, source: 'rule' },
      { id: unruled, category: food, source: 'payee' },
    ]);
  });

  it('falls back to payee history when a rule sets a deleted category', async () => {
    const { account, food, bills, kroger } = await setUp();
    await insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'contains', field: 'notes', value: 'electricity' }],
      actions: [{ op: 'set', field: 'category', value: bills }],
    });
    // Deleting a category leaves the rules that set it unchanged
    await db.deleteCategory({ id: bills });
    await addTransaction({ account, payee: kroger, category: food });
    const ruled = await addTransaction({
      account,
      payee: kroger,
      notes: 'Electricity bill',
    });

    expect(await suggest([ruled])).toEqual([
      { id: ruled, category: food, source: 'payee' },
    ]);
  });

  it('writes nothing, even for a rule that renames the payee to a new one', async () => {
    const { account, food, bills, kroger } = await setUp();
    await insertRule({
      stage: 'pre',
      conditionsOp: 'and',
      conditions: [{ op: 'contains', field: 'notes', value: 'online' }],
      actions: [{ op: 'set', field: 'payee_name', value: 'Kroger Online' }],
    });
    await insertRule({
      stage: null,
      conditionsOp: 'and',
      conditions: [{ op: 'contains', field: 'notes', value: 'online' }],
      actions: [{ op: 'set', field: 'category', value: bills }],
    });
    await addTransaction({ account, payee: kroger, category: food });
    const ruled = await addTransaction({
      account,
      payee: kroger,
      notes: 'online order',
    });
    const unruled = await addTransaction({ account, payee: kroger });
    const before = await everyTable();

    expect(await suggest([ruled, unruled])).toEqual([
      { id: ruled, category: bills, source: 'rule' },
      { id: unruled, category: food, source: 'payee' },
    ]);

    expect(await everyTable()).toEqual(before);
  });
});

/** Every row of every table, to check nothing was written. */
async function everyTable() {
  const tables = await db.all<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
  );
  return Promise.all(
    tables.map(async ({ name }) => ({
      name,
      rows: await db.all(`SELECT * FROM "${name}"`),
    })),
  );
}
