import { aqlQuery } from '#server/aql';
import * as db from '#server/db';
import { loadMappings } from '#server/db/mappings';
import { q } from '#shared/query';
import { uncategorizedTransactionsFilter } from '#shared/uncategorized';

import * as transfer from './transfer';

beforeEach(async () => {
  await global.emptyDatabase()();
  await loadMappings();
});

async function setUpBudget() {
  await db.insertCategoryGroup({ id: 'group1', name: 'group1', is_income: 0 });
  await db.insertCategory({
    id: 'food',
    name: 'Food',
    cat_group: 'group1',
    is_income: 0,
  });
  await db.insertAccount({ id: 'checking', name: 'Checking' });
  await db.insertAccount({ id: 'savings', name: 'Savings' });
  await db.insertAccount({ id: 'mortgage', name: 'Mortgage', offbudget: 1 });
  await db.insertPayee({ name: '', transfer_acct: 'checking' });
  await db.insertPayee({ name: '', transfer_acct: 'savings' });
  await db.insertPayee({ name: '', transfer_acct: 'mortgage' });
}

async function transferPayee(accountId: string) {
  const payee = await db.first<db.DbPayee>(
    'SELECT * FROM payees WHERE transfer_acct = ?',
    [accountId],
  );
  return payee!.id;
}

async function insertTransfer(from: string, to: string, amount: number) {
  const transaction = {
    account: from,
    amount,
    payee: await transferPayee(to),
    date: '2026-12-01',
  };
  const id = await db.insertTransaction(transaction);
  await transfer.onInsert({ ...transaction, id });
}

async function countUncategorized() {
  const { data } = await aqlQuery(
    q('transactions')
      .filter(uncategorizedTransactionsFilter())
      .calculate({ $count: '$id' }),
  );
  return data;
}

describe('uncategorized transactions', () => {
  test('counts only transactions that need a category', async () => {
    await setUpBudget();
    const grocer = await db.insertPayee({ name: 'Grocer' });

    // Need a category: 2
    await db.insertTransaction({
      account: 'checking',
      amount: -1000,
      payee: grocer,
      date: '2026-12-01',
    });
    await db.insertTransaction({
      account: 'savings',
      amount: -2000,
      payee: grocer,
      date: '2026-12-02',
    });

    // Already categorized: not counted
    await db.insertTransaction({
      account: 'checking',
      amount: -3000,
      payee: grocer,
      category: 'food',
      date: '2026-12-03',
    });

    // Transfer between two on-budget accounts: neither leg needs a category
    await insertTransfer('checking', 'savings', -5000);

    // Transfer to an off-budget account: the on-budget leg needs a category (1)
    await insertTransfer('checking', 'mortgage', -7000);

    // Uncategorized transaction in an off-budget account: not counted
    await db.insertTransaction({
      account: 'mortgage',
      amount: -100,
      payee: grocer,
      date: '2026-12-04',
    });

    // Split: the parent is not counted, the uncategorized child is (1)
    await db.insertTransaction({
      id: 'split-parent',
      account: 'checking',
      amount: -4000,
      payee: grocer,
      date: '2026-12-05',
      is_parent: true,
    });
    await db.insertTransaction({
      id: 'split-child-1',
      account: 'checking',
      amount: -1500,
      payee: grocer,
      date: '2026-12-05',
      is_child: true,
      parent_id: 'split-parent',
    });
    await db.insertTransaction({
      id: 'split-child-2',
      account: 'checking',
      amount: -2500,
      payee: grocer,
      category: 'food',
      date: '2026-12-05',
      is_child: true,
      parent_id: 'split-parent',
    });

    expect(await countUncategorized()).toBe(4);
  });
});
